import { TRPCError } from '@trpc/server'
import { z } from 'zod'

import { createTRPCRouter, publicProcedure } from '../../trpc'

import type { OtpVerifyResult } from '~/server/modules/auth/auth.service'
import { emailLogin, emailVerifyOtp } from '~/server/modules/auth/auth.service'
import { loginUserByEmail } from '~/server/modules/user/user.service'
import {
  emailSignInSchema,
  emailVerifyOtpSchema,
  OTP_PREFIX_LENGTH,
} from '~/validators/auth'

const INVALID_OR_EXPIRED_ERROR = {
  code: 'BAD_REQUEST',
  message: 'Token is invalid or has expired. Please request a new OTP.',
} as const

/** tRPC error mapping for each failed OTP verification outcome. */
export const OTP_VERIFY_ERRORS: Record<
  Exclude<OtpVerifyResult, 'verified'>,
  { code: 'BAD_REQUEST' | 'TOO_MANY_REQUESTS'; message: string }
> = {
  expired: INVALID_OR_EXPIRED_ERROR,
  invalid: INVALID_OR_EXPIRED_ERROR,
  locked: {
    code: 'TOO_MANY_REQUESTS',
    message: 'Wrong OTP was entered too many times. Please request a new OTP.',
  },
  reused: {
    code: 'BAD_REQUEST',
    message:
      'Wrong OTP entered or OTP already used, make sure to use the OTP that corresponds to the 3 character prefix.',
  },
}

export const emailAuthRouter = createTRPCRouter({
  // Rate limiting for auth endpoints is handled by the default rate limit middleware.
  login: publicProcedure
    .input(emailSignInSchema)
    .output(
      z.object({
        email: z.email(),
        otpPrefix: z.string().length(OTP_PREFIX_LENGTH),
      })
    )
    .mutation(async ({ input: { email, codeChallenge } }) => {
      // returnedEmail may differ from input email
      const sent = await emailLogin({
        codeChallenge,
        email,
      })

      if (sent.status !== 'sent') {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Please refresh and try again.',
        })
      }

      return {
        email: sent.email,
        otpPrefix: sent.otpPrefix,
      }
    }),
  verifyOtp: publicProcedure
    .input(emailVerifyOtpSchema)
    .mutation(async ({ input: { email, token, codeVerifier }, ctx }) => {
      const verified = await emailVerifyOtp({
        codeVerifier,
        email,
        logger: ctx.logger,
        token,
      })

      if (verified !== 'verified') {
        throw new TRPCError(OTP_VERIFY_ERRORS[verified])
      }

      const user = await loginUserByEmail(email, ctx.logger)
      const sessionId = crypto.randomUUID()
      ctx.session.userId = user.id
      ctx.session.sessionId = sessionId
      await ctx.session.save()

      // userId is payload-borne on these events, so ctx.logger (already carrying
      // client_ip / user_agent from headers) is sufficient; no rebuild needed.
      ctx.logger.audit.authn.sessionCreated({ sessionId, userId: user.id })
      ctx.logger.audit.authn.loginSucceeded({
        privileged: true,
        role: 'user',
        sessionId,
        userId: user.id,
        username: user.email,
      })

      return user
    }),
})
