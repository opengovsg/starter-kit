import { randomBytes } from 'node:crypto'

import { z } from 'zod'

import { db } from '@acme/db'

import { createTRPCRouter, publicProcedure } from '../../trpc'

import { emailLogin, emailVerifyOtp } from '~/server/modules/auth/auth.service'
import { loginUserByEmail } from '~/server/modules/user/user.service'
import { hashSessionId, sessionOptions } from '~/server/session-options'
import {
  emailSignInSchema,
  emailVerifyOtpSchema,
  OTP_PREFIX_LENGTH,
} from '~/validators/auth'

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
      const { email: returnedEmail, otpPrefix } = await emailLogin({
        codeChallenge,
        email,
      })

      return {
        email: returnedEmail,
        otpPrefix,
      }
    }),
  verifyOtp: publicProcedure
    .input(emailVerifyOtpSchema)
    .mutation(async ({ input: { email, token, codeVerifier }, ctx }) => {
      await emailVerifyOtp({ codeVerifier, email, logger: ctx.logger, token })
      const user = await loginUserByEmail(email, ctx.logger)
      const rawSessionId = randomBytes(32).toString('base64url')
      // Logged in place of the raw id, which is a bearer secret.
      const sessionId = hashSessionId(rawSessionId)
      await db.session.create({
        data: {
          expiresAt: new Date(Date.now() + sessionOptions.ttl * 1000),
          id: sessionId,
          userId: user.id,
        },
      })
      ctx.session.userId = user.id
      ctx.session.sessionId = rawSessionId
      await ctx.session.save()
      await db.session.deleteMany({
        where: { expiresAt: { lte: new Date() }, userId: user.id },
      })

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
