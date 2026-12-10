import { describe, expect, it } from 'vitest'

import { OTP_VERIFY_ERRORS } from '../auth.email.router'

describe('auth email errors', () => {
  it('maps each OTP failure to the existing client message', () => {
    expect(OTP_VERIFY_ERRORS.locked.message).toContain(
      'Wrong OTP was entered too many times'
    )
    expect(OTP_VERIFY_ERRORS.expired.message).toContain(
      'Token is invalid or has expired'
    )
    expect(OTP_VERIFY_ERRORS.invalid.message).toContain(
      'Token is invalid or has expired'
    )
    expect(OTP_VERIFY_ERRORS.reused.message).toContain(
      'Wrong OTP entered or OTP already used'
    )
  })

  it('maps a locked OTP to too many requests', () => {
    expect(OTP_VERIFY_ERRORS.locked.code).toBe('TOO_MANY_REQUESTS')
  })
})
