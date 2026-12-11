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

    it('should purge expired verification tokens', async () => {
      await db.verificationToken.createMany({
        data: [
          {
            identifier: 'expired',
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

      expect(identifiers).toHaveLength(2)
      expect(identifiers).not.toContainEqual({ identifier: 'expired' })
      expect(identifiers).toContainEqual({ identifier: 'live' })
    })
  })
})
