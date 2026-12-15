import { TRPCError } from '@trpc/server'
import { add } from 'date-fns/add'

import '../../mail/__mocks__/mail.service'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mock, mockDeep } from 'vitest-mock-extended'
import { resetTables } from '~tests/db/utils'

import type { Logger } from '@acme/logging'

import { db } from '@acme/db'

import * as mailService from '../../mail/mail.service'
import { emailLogin, emailVerifyOtp } from '../auth.service'
import { createAuthToken, createVfnIdentifier } from '../auth.utils'

import { env } from '~/env'
import {
  ssCreatePkceChallenge,
  ssCreatePkceVerifier,
} from '~/lib/pkce/server-pkce'
import {
  OTP_MAX_PER_WINDOW,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_WINDOW_SECONDS,
} from '~/validators/auth'

const mockedMailService = mock(mailService)
const logger = mockDeep<Logger>()

const OTP_IN_EMAIL_REGEX = /<b>(?<otp>.+?)<\/b>/u

// emailLogin never returns the OTP, so read it from the sent email body
const loginAndGetOtp = async (params: Parameters<typeof emailLogin>[0]) => {
  await emailLogin(params)
  const body = mockedMailService.sendMail.mock.lastCall?.[0].body ?? ''

  return OTP_IN_EMAIL_REGEX.exec(body)?.groups?.otp ?? ''
}

const TOO_MANY_OTP_REQUESTS_MESSAGE = 'Too many OTP requests for this email.'

// Moves the clock past the per-recipient resend cooldown
const waitOutCooldown = () => {
  vi.setSystemTime(
    add(new Date(), { seconds: OTP_RESEND_COOLDOWN_SECONDS + 1 })
  )
}

const INVALID_OR_EXPIRED_MESSAGE = 'Token is invalid or has expired'

const WRONG_OTP_OR_REUSED_MESSAGE =
  'Wrong OTP entered or OTP already used, make sure to use the OTP that corresponds to the 3 character prefix.'

describe('auth.service', () => {
  beforeEach(async () => {
    await resetTables(['VerificationToken', 'User', 'Account'])
    mockedMailService.sendMail.mockClear()
    // Fake only Date so the cooldown can be skipped without stalling DB I/O
    vi.useFakeTimers({ toFake: ['Date'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe(emailLogin, () => {
    it('should create a verification token and send OTP email', async () => {
      const email = 'test@example.com'
      const codeChallenge = 'test-codeChallenge-123'

      const result = await emailLogin({ codeChallenge, email })

      expect(result).toStrictEqual({
        email,
        otpPrefix: expect.any(String),
      })

      // Verify token was created in database with vfnIdentifier
      const vfnIdentifier = createVfnIdentifier({ codeChallenge, email })

      const token = await db.verificationToken.findUnique({
        where: { identifier: vfnIdentifier },
      })

      expect(token).toBeDefined()
      expect(mockedMailService.sendMail).toHaveBeenCalledWith({
        body: expect.any(String),
        recipient: email,
        subject: expect.stringContaining('Sign in to '),
      })
    })

    it('should throw when code challenge is reused', async () => {
      const email = 'test@example.com'
      const codeChallenge = 'test-codeChallenge-123'

      await emailLogin({ codeChallenge, email })
      waitOutCooldown()

      await expect(emailLogin({ codeChallenge, email })).rejects.toThrow(
        'Please refresh and try again.'
      )
    })

    it('should allow different codeChallenges for same email', async () => {
      const email = 'test@example.com'
      const codeChallenge1 = 'test-codeChallenge-1'
      const codeChallenge2 = 'test-codeChallenge-2'

      await emailLogin({ codeChallenge: codeChallenge1, email })
      waitOutCooldown()
      await emailLogin({ codeChallenge: codeChallenge2, email })

      // Should have two records with different codeChallenges
      const vfnIdentifier1 = createVfnIdentifier({
        codeChallenge: codeChallenge1,
        email,
      })

      const vfnIdentifier2 = createVfnIdentifier({
        codeChallenge: codeChallenge2,
        email,
      })

      const token1 = await db.verificationToken.findUnique({
        where: { identifier: vfnIdentifier1 },
      })

      const token2 = await db.verificationToken.findUnique({
        where: { identifier: vfnIdentifier2 },
      })

      expect(token1).toBeDefined()
      expect(token2).toBeDefined()
      expect(token1?.token).not.toBe(token2?.token)
    })
  })

  describe('emailLogin per-recipient throttle', () => {
    const email = 'victim@example.com'

    // Requests OTPs one after another, each past the resend cooldown, and
    // returns 'sent' or the error code for each request
    const requestOtpsPastCooldown = async (count: number) => {
      const outcomes: string[] = []

      for (const i of Array.from({ length: count }, (_, n) => n)) {
        waitOutCooldown()

        // oxlint-disable-next-line eslint/no-await-in-loop -- each request must see the rows of the previous one
        const [result] = await Promise.allSettled([
          emailLogin({ codeChallenge: `challenge-${i}`, email }),
        ])

        if (result.status === 'fulfilled') {
          outcomes.push('sent')
        } else {
          outcomes.push(
            result.reason instanceof TRPCError ? result.reason.code : 'other'
          )
        }
      }

      return outcomes
    }

    it('should reject a new OTP within the resend cooldown', async () => {
      await emailLogin({ codeChallenge: 'challenge-1', email })

      await expect(
        emailLogin({ codeChallenge: 'challenge-2', email })
      ).rejects.toMatchObject({
        code: 'TOO_MANY_REQUESTS',
        message: expect.stringContaining(TOO_MANY_OTP_REQUESTS_MESSAGE),
      })
      expect(mockedMailService.sendMail).toHaveBeenCalledOnce()
      await expect(
        db.verificationToken.count({ where: { email } })
      ).resolves.toBe(1)
    })

    it('should send at most the allowed OTPs per window', async () => {
      const outcomes = await requestOtpsPastCooldown(OTP_MAX_PER_WINDOW + 3)

      expect(outcomes).toStrictEqual([
        ...Array.from({ length: OTP_MAX_PER_WINDOW }).fill('sent'),
        ...Array.from({ length: 3 }).fill('TOO_MANY_REQUESTS'),
      ])
      expect(mockedMailService.sendMail).toHaveBeenCalledTimes(
        OTP_MAX_PER_WINDOW
      )
      await expect(
        db.verificationToken.count({ where: { email } })
      ).resolves.toBe(OTP_MAX_PER_WINDOW)
    })

    it('should cap concurrent requests for one email', async () => {
      const results = await Promise.allSettled(
        Array.from(
          { length: 10 },
          async (_, i) =>
            await emailLogin({ codeChallenge: `concurrent-${i}`, email })
        )
      )

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      expect(mockedMailService.sendMail).toHaveBeenCalledOnce()
    })

    it('should allow OTPs again once the window has passed', async () => {
      await requestOtpsPastCooldown(OTP_MAX_PER_WINDOW)

      vi.setSystemTime(add(new Date(), { seconds: OTP_WINDOW_SECONDS }))

      await expect(
        emailLogin({ codeChallenge: 'challenge-after-window', email })
      ).resolves.toBeDefined()
    })

    it('should purge rows past expiry and the window', async () => {
      const stale = add(new Date(), {
        seconds: -Math.max(env.OTP_EXPIRY, OTP_WINDOW_SECONDS) - 1,
      })

      await db.verificationToken.createMany({
        data: [
          { email, identifier: 'stale-1', issuedAt: stale, token: 'x' },
          { email, identifier: 'stale-2', issuedAt: stale, token: 'x' },
          {
            email: 'other@example.com',
            identifier: 'stale-other',
            issuedAt: stale,
            token: 'x',
          },
          // Written before the email column existed
          { identifier: 'stale-legacy', issuedAt: stale, token: 'x' },
        ],
      })

      await emailLogin({ codeChallenge: 'fresh', email })

      const identifiers = await db.verificationToken.findMany({
        select: { identifier: true },
        where: { email },
      })

      expect(identifiers).toStrictEqual([
        { identifier: createVfnIdentifier({ codeChallenge: 'fresh', email }) },
      ])
      // Only the requesting email's rows and legacy rows are purged
      await expect(
        db.verificationToken.count({ where: { email: 'other@example.com' } })
      ).resolves.toBe(1)
      await expect(
        db.verificationToken.count({ where: { email: '' } })
      ).resolves.toBe(0)
    })

    it('should share one budget across +tag and case variants of a mailbox', async () => {
      await emailLogin({ codeChallenge: 'challenge-1', email })

      await expect(
        emailLogin({
          codeChallenge: 'challenge-2',
          email: 'Victim+1@Example.com',
        })
      ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' })
      expect(mockedMailService.sendMail).toHaveBeenCalledOnce()
    })

    it('should not throttle a different email', async () => {
      await emailLogin({ codeChallenge: 'challenge-1', email })

      await expect(
        emailLogin({ codeChallenge: 'challenge-1', email: 'other@example.com' })
      ).resolves.toBeDefined()
      expect(mockedMailService.sendMail).toHaveBeenCalledTimes(2)
    })
  })

  describe(emailVerifyOtp, () => {
    it('should successfully verify a valid OTP', async () => {
      const email = 'test@example.com'
      const codeVerifier = ssCreatePkceVerifier()
      const codeChallenge = ssCreatePkceChallenge(codeVerifier)

      // Create a verification token
      const token = await loginAndGetOtp({ codeChallenge, email })

      await emailVerifyOtp({ codeVerifier, email, logger, token })

      // Token should be deleted after successful verification
      const vfnIdentifier = createVfnIdentifier({ codeChallenge, email })

      const verificationToken = await db.verificationToken.findUnique({
        where: { identifier: vfnIdentifier },
      })

      expect(verificationToken).toBeNull()
    })

    it('should reject a correct OTP with wrong codeVerifier', async () => {
      const email = 'test@example.com'
      const correctVerifier = ssCreatePkceVerifier()
      const wrongVerifier = ssCreatePkceVerifier()
      const codeChallenge = ssCreatePkceChallenge(correctVerifier)

      // Create a verification token
      const token = await loginAndGetOtp({ codeChallenge, email })

      // Should throw
      await expect(
        emailVerifyOtp({ codeVerifier: wrongVerifier, email, logger, token })
      ).rejects.toThrow(WRONG_OTP_OR_REUSED_MESSAGE)
    })

    it('should throw error for non-existent codeChallenge', async () => {
      const email = 'test@example.com'
      const codeVerifier = ssCreatePkceVerifier()
      const token = '123456'

      await expect(
        emailVerifyOtp({ codeVerifier, email, logger, token })
      ).rejects.toThrow(WRONG_OTP_OR_REUSED_MESSAGE)
    })

    it('should reject a wrong OTP with wrong codeVerifier', async () => {
      const email = 'test@example.com'
      const correctVerifier = ssCreatePkceVerifier()
      const correctCodeChallenge = ssCreatePkceChallenge(correctVerifier)

      const wrongVerifier = ssCreatePkceVerifier()

      // Create a verification token
      await emailLogin({ codeChallenge: correctCodeChallenge, email })

      const wrongToken = 'WRONG6'

      // Should throw
      await expect(
        emailVerifyOtp({
          codeVerifier: wrongVerifier,
          email,
          logger,
          token: wrongToken,
        })
      ).rejects.toThrow(WRONG_OTP_OR_REUSED_MESSAGE)
    })

    it('should reject a wrong OTP with correct codeVerifier', async () => {
      const email = 'test@example.com'
      const codeVerifier = ssCreatePkceVerifier()
      const codeChallenge = ssCreatePkceChallenge(codeVerifier)
      const wrongToken = 'WRONG6'

      await emailLogin({ codeChallenge, email })
      await expect(
        emailVerifyOtp({ codeVerifier, email, logger, token: wrongToken })
      ).rejects.toThrow(INVALID_OR_EXPIRED_MESSAGE)
    })

    it('should reject an expired OTP with correct codeVerifier', async () => {
      const email = 'test@example.com'
      const codeVerifier = ssCreatePkceVerifier()
      const codeChallenge = ssCreatePkceChallenge(codeVerifier)

      const { token, hashedToken } = await createAuthToken({
        codeChallenge,
        email,
      })

      const vfnIdentifier = createVfnIdentifier({
        codeChallenge,
        email,
      })

      // Create a verification token with an old issuedAt date
      // 700 seconds ago (beyond 600s expiry)
      const oldDate = add(new Date(), { seconds: -700 })
      await db.verificationToken.create({
        data: {
          email,
          identifier: vfnIdentifier,
          issuedAt: oldDate,
          token: hashedToken,
        },
      })

      await expect(
        emailVerifyOtp({ codeVerifier, email, logger, token })
      ).rejects.toThrow(INVALID_OR_EXPIRED_MESSAGE)
    })

    it('should increment attempts on each verification try', async () => {
      const email = 'test@example.com'
      const codeVerifier = ssCreatePkceVerifier()
      const codeChallenge = ssCreatePkceChallenge(codeVerifier)
      const wrongToken = 'WRONG6'

      await emailLogin({ codeChallenge, email })
      const identifier = createVfnIdentifier({ codeChallenge, email })

      // Make 2 failed attempts
      const verifyAndAssertAttempts = async (attempt: number) => {
        await expect(
          emailVerifyOtp({ codeVerifier, email, logger, token: wrongToken })
        ).rejects.toThrow(INVALID_OR_EXPIRED_MESSAGE)

        const verificationToken = await db.verificationToken.findUnique({
          where: { identifier },
        })

        expect(verificationToken?.attempts).toBe(attempt)
      }

      await verifyAndAssertAttempts(1)
      await verifyAndAssertAttempts(2)
    })

    it('should reject after too many failed attempts (>5)', async () => {
      const email = 'test@example.com'
      const codeVerifier = ssCreatePkceVerifier()
      const codeChallenge = ssCreatePkceChallenge(codeVerifier)
      const token = 'WRONG6'

      await emailLogin({ codeChallenge, email })

      // Make 5 failed attempts
      const verifyWrongOtp = async () => {
        await expect(
          emailVerifyOtp({ codeVerifier, email, logger, token })
        ).rejects.toThrow(INVALID_OR_EXPIRED_MESSAGE)
      }

      await verifyWrongOtp()
      await verifyWrongOtp()
      await verifyWrongOtp()
      await verifyWrongOtp()
      await verifyWrongOtp()

      // 6th attempt should give TOO_MANY_REQUESTS
      await expect(
        emailVerifyOtp({ codeVerifier, email, logger, token })
      ).rejects.toThrow('Wrong OTP was entered too many times')
    })

    it('should delete verification token after successful verification', async () => {
      const email = 'test@example.com'
      const codeVerifier = ssCreatePkceVerifier()
      const codeChallenge = ssCreatePkceChallenge(codeVerifier)
      const token = await loginAndGetOtp({ codeChallenge, email })

      await emailVerifyOtp({ codeVerifier, email, logger, token })

      // Token should be deleted
      const vfnIdentifier = createVfnIdentifier({
        codeChallenge,
        email,
      })

      const verificationToken = await db.verificationToken.findUnique({
        where: { identifier: vfnIdentifier },
      })

      expect(verificationToken).toBeNull()
    })

    it('should prevent token reuse after successful verification', async () => {
      const email = 'test@example.com'
      const codeVerifier = ssCreatePkceVerifier()
      const codeChallenge = ssCreatePkceChallenge(codeVerifier)
      const token = await loginAndGetOtp({ codeChallenge, email })

      // First verification succeeds
      await expect(
        emailVerifyOtp({ codeVerifier, email, logger, token })
      ).resolves.toBeDefined()

      // Second verification with same token should fail
      await expect(
        emailVerifyOtp({ codeVerifier, email, logger, token })
      ).rejects.toThrow(WRONG_OTP_OR_REUSED_MESSAGE)
    })
  })
})
