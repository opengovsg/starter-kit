import type { BetterAuthPlugin } from 'better-auth'
import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { APIError, createAuthEndpoint } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import { nextCookies } from 'better-auth/next-js'
import { z } from 'zod'

import { db } from '@acme/db'

import { env } from '~/env'
import { extractIpAddress } from '~/server/utils/request'

const secure = env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test'

/**
 * Sign-in itself (email OTP) lives in `modules/auth`. Once it has verified
 * the user, it calls this endpoint to start a better-auth session. Server-only:
 * it has no HTTP path, so only `auth.api` can reach it.
 */
const otpSession = () =>
  ({
    endpoints: {
      createSessionForUser: createAuthEndpoint.serverOnly(
        { body: z.object({ userId: z.string().min(1) }), method: 'POST' },
        async (ctx) => {
          const { internalAdapter } = ctx.context
          const user = await internalAdapter.findUserById(ctx.body.userId)

          if (!user) {
            throw new APIError('BAD_REQUEST')
          }

          const session = await internalAdapter.createSession(user.id, false, {
            ipAddress: ctx.headers ? extractIpAddress(ctx.headers) : null,
          })

          await setSessionCookie(ctx, { session, user })

          return { sessionId: session.id }
        }
      ),
    },
    id: 'otp-session',
  }) satisfies BetterAuthPlugin

/**
 * better-auth owns sessions only: a `Session` row per signed-in browser and
 * the cookie that points at it.
 *
 * Its HTTP handler is deliberately not mounted (there is no
 * `/api/auth/[...all]` route), so none of its endpoints are reachable from
 * the network. Mount it when you add a better-auth sign-in method, such as a
 * social provider.
 */
export const auth = betterAuth({
  advanced: {
    cookies: {
      session_token: {
        attributes: { secure },
        // `__Host-` makes browsers reject the cookie unless it is Secure, has
        // Path=/ and no Domain, so a sibling subdomain cannot plant or shadow
        // it. Browsers drop `__Host-` cookies without Secure, so plain-http
        // local dev keeps the unprefixed name.
        name: secure ? '__Host-auth.session-token' : 'auth.session-token',
      },
    },
    // Ids come from the Prisma schema defaults.
    database: { generateId: false },
    // better-auth trusts proxies by address, this app by hop count
    // (TRUSTED_PROXY_HOPS). So it never reads x-forwarded-for itself:
    // `createSessionForUser` passes in the address `extractIpAddress` trusts.
    ipAddress: { disableIpTracking: true },
    // Off so the `__Secure-` prefix is not added in front of `__Host-`.
    useSecureCookies: false,
  },
  baseURL: env.NEXT_PUBLIC_APP_URL ?? `http://localhost:${env.PORT}`,
  database: prismaAdapter(db, { provider: 'postgresql' }),
  // nextCookies must stay last: it copies Set-Cookie onto the Next response.
  plugins: [otpSession(), nextCookies()],
  secret: env.SESSION_SECRET,
  session: {
    // A session ends 7 days after sign-in, however much it is used.
    // better-auth would otherwise push the expiry back on every use, and it
    // has no absolute cap to stop an active session living forever.
    disableSessionRefresh: true,
    expiresIn: 60 * 60 * 24 * 7,
  },
  telemetry: { enabled: false },
})
