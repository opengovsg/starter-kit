import '~/server/modules/mail/__mocks__/mail.service'
import { beforeEach, describe, expect, it } from 'vitest'
import { resetTables } from '~tests/db/utils'
import { createTestCaller, createTestContext } from '~tests/trpc'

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
  })
})
