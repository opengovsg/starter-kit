import '~/server/modules/mail/__mocks__/mail.service'
import { sub } from 'date-fns/sub'
import { beforeEach, describe, expect, it } from 'vitest'
import { resetTables } from '~tests/db/utils'
import { createTestCaller, createTestContext } from '~tests/trpc'

import { db } from '@acme/db'

import { env } from '~/env'
import {
  ssCreatePkceChallenge,
  ssCreatePkceVerifier,
} from '~/lib/pkce/server-pkce'

describe('emailAuthRouter', () => {
  beforeEach(async () => {
    await resetTables(['VerificationToken'])
  })

  describe('login', () => {
    it('should not return the OTP to the caller', async () => {
      const email = 'test@open.gov.sg'
      const caller = createTestCaller(createTestContext())

      const result = await caller.auth.email.login({
        codeChallenge: ssCreatePkceChallenge(ssCreatePkceVerifier()),
        email,
      })

      expect(result).toStrictEqual({ email, otpPrefix: expect.any(String) })
    })

    it('should purge verification tokens a day past expiry', async () => {
      await db.verificationToken.createMany({
        data: [
          {
            identifier: 'stale',
            issuedAt: sub(new Date(), { days: 1, seconds: env.OTP_EXPIRY + 1 }),
            token: 'hash',
          },
          {
            identifier: 'recently-expired',
            issuedAt: sub(new Date(), { seconds: env.OTP_EXPIRY + 1 }),
            token: 'hash',
          },
          { identifier: 'live', issuedAt: new Date(), token: 'hash' },
        ],
      })
      const caller = createTestCaller(createTestContext())

      await caller.auth.email.login({
        codeChallenge: ssCreatePkceChallenge(ssCreatePkceVerifier()),
        email: 'test@open.gov.sg',
      })

      const identifiers = await db.verificationToken.findMany({
        select: { identifier: true },
      })

      expect(identifiers).toHaveLength(3)
      expect(identifiers).not.toContainEqual({ identifier: 'stale' })
      expect(identifiers).toContainEqual({ identifier: 'recently-expired' })
      expect(identifiers).toContainEqual({ identifier: 'live' })
    })
  })

  describe('verifyOtp', () => {
    it('should report an expired OTP as expired after another login runs the purge', async () => {
      const email = 'test@open.gov.sg'
      const codeVerifier = ssCreatePkceVerifier()
      const caller = createTestCaller(createTestContext())

      await caller.auth.email.login({
        codeChallenge: ssCreatePkceChallenge(codeVerifier),
        email,
      })
      await db.verificationToken.updateMany({
        data: { issuedAt: sub(new Date(), { seconds: env.OTP_EXPIRY + 1 }) },
      })
      await caller.auth.email.login({
        codeChallenge: ssCreatePkceChallenge(ssCreatePkceVerifier()),
        email: 'other@open.gov.sg',
      })

      // A purged row would instead fail as "OTP already used".
      await expect(
        caller.auth.email.verifyOtp({ codeVerifier, email, token: '12345678' })
      ).rejects.toMatchObject({
        code: 'BAD_REQUEST',
        message: 'Token is invalid or has expired. Please request a new OTP.',
      })
    })
  })
})
