import { TRPCError } from '@trpc/server'
import { add } from 'date-fns/add'
import { format } from 'date-fns/format'
import { min } from 'date-fns/min'
import { sub } from 'date-fns/sub'

import type { Logger } from '@acme/logging'

import { db } from '@acme/db'

import { sendMail } from '../mail/mail.service'
import {
  createAuthToken,
  createVfnIdentifier,
  createVfnPrefix,
  isValidToken,
  toMailbox,
} from './auth.utils'

import { Prisma } from '@acme/db/client'
import { env } from '~/env'
import { ssCreatePkceChallenge } from '~/lib/pkce/server-pkce'
import { getBaseUrl } from '~/utils/get-base-url'
import {
  OTP_MAX_PER_WINDOW,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_WINDOW_SECONDS,
} from '~/validators/auth'

export const emailLogin = async ({
  email,
  codeChallenge,
}: {
  email: string
  codeChallenge: string
}) => {
  const identifier = createVfnIdentifier({ codeChallenge, email })
  const { token, hashedToken } = await createAuthToken({ codeChallenge, email })

  const mailbox = toMailbox(email)
  let issuedAt: Date

  try {
    issuedAt = await db.$transaction(async (tx) => {
      // Serialise issuance per mailbox so concurrent requests cannot all
      // pass the checks below before any of them inserts.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`otp-issue:${mailbox}`}, 0))`

      const now = new Date()
      const windowStart = sub(now, { seconds: OTP_WINDOW_SECONDS })

      // Rows past both expiry and the throttle window serve no purpose, so
      // this caps the rows kept per recipient at OTP_MAX_PER_WINDOW. Rows
      // written before the email column existed have email '' and are
      // purged alongside, so that backlog drains too.
      await tx.verificationToken.deleteMany({
        where: {
          email: { in: [mailbox, ''] },
          issuedAt: {
            lt: min([windowStart, sub(now, { seconds: env.OTP_EXPIRY })]),
          },
        },
      })

      const recent = await tx.verificationToken.aggregate({
        _count: true,
        _max: { issuedAt: true },
        where: { email: mailbox, issuedAt: { gte: windowStart } },
      })

      const latest = recent._max.issuedAt

      if (
        recent._count >= OTP_MAX_PER_WINDOW ||
        (latest !== null &&
          latest > sub(now, { seconds: OTP_RESEND_COOLDOWN_SECONDS }))
      ) {
        // Same message either way, and nothing about whether an account exists
        throw new TRPCError({
          code: 'TOO_MANY_REQUESTS',
          message:
            'Too many OTP requests for this email. Please wait a while before requesting a new OTP.',
        })
      }

      const created = await tx.verificationToken.create({
        data: {
          email: mailbox,
          identifier,
          issuedAt: now,
          token: hashedToken,
        },
        select: {
          issuedAt: true,
        },
      })

      return created.issuedAt
    })
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      // P2025 cant happen currently because there is no relation on verificationToken table
      // That means a duplicate code challenge was used with the same email
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Please refresh and try again.',
      })
    }

    throw error
  }

  const url = new URL(getBaseUrl())
  // for frontend display purposes: helps user to match OTP to session
  const otpPrefix = createVfnPrefix()
  const expiry = add(issuedAt, { seconds: env.OTP_EXPIRY })
  await sendMail({
    body: `Your OTP is ${otpPrefix}-<b>${token}</b>. It will expire on ${format(
      expiry,
      'dd MMM yyyy, h:mmaaa'
    )}.
      Please use this to login to your account.
      <p>If your OTP does not work, please request for a new one.</p>`,
    recipient: email,
    subject: `Sign in to ${url.host}`,
  })

  // return email if you want to send the OTP to a different email
  return {
    email,
    otpPrefix,
  }
}

export const emailVerifyOtp = async ({
  email,
  token,
  codeVerifier,
  logger,
}: {
  email: string
  token: string
  codeVerifier: string
  logger: Logger
}) => {
  const codeChallenge = ssCreatePkceChallenge(codeVerifier)
  const vfnIdentifier = createVfnIdentifier({ codeChallenge, email })

  try {
    // Not in transaction, because we do not want it to rollback
    const hashedToken = await db.verificationToken.update({
      data: {
        attempts: {
          increment: 1,
        },
      },
      where: {
        identifier: vfnIdentifier,
      },
    })

    if (hashedToken.attempts > 5) {
      logger.audit.authn.loginFailed({
        attemptCount: hashedToken.attempts,
        privileged: true,
        reason: 'too_many_attempts',
        username: email,
      })
      throw new TRPCError({
        code: 'TOO_MANY_REQUESTS',
        message:
          'Wrong OTP was entered too many times. Please request a new OTP.',
      })
    }

    // Expired
    const hasExpired =
      add(hashedToken.issuedAt, { seconds: env.OTP_EXPIRY }) < new Date()

    // Always hash, even when expired, so response time doesn't reveal expiry
    const isValid = await isValidToken({
      codeChallenge,
      email,
      hash: hashedToken.token,
      token,
    })

    if (hasExpired || !isValid) {
      logger.audit.authn.loginFailed({
        attemptCount: hashedToken.attempts,
        privileged: true,
        reason: hasExpired ? 'otp_expired' : 'otp_invalid',
        username: email,
      })
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Token is invalid or has expired. Please request a new OTP.',
      })
    }

    // NOTE: You can also use `kysely` for your queries
    // if you want more fine-grained control.
    // Valid token, delete record to prevent reuse
    return await db.$kysely
      .deleteFrom('VerificationToken')
      .where('identifier', '=', vfnIdentifier)
      .returningAll()
      .executeTakeFirstOrThrow(
        // NOTE: If we are unable to find the token,
        // this means that it has been deleted between
        // our initial query and the deletion here
        () =>
          new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'Token is invalid or has expired. Please request a new OTP.',
          })
      )
  } catch (error) {
    // see error code here: https://www.prisma.io/docs/orm/reference/error-reference#p2025
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      // The codeChallenge does not exist: the OTP was used on a different
      // session than it was generated for, or it is being replayed.
      logger.audit.authn.tokenReused({
        context: { email },
        tokenId: codeChallenge,
      })
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message:
          'Wrong OTP entered or OTP already used, make sure to use the OTP that corresponds to the 3 character prefix.',
      })
    }

    throw error
  }
}
