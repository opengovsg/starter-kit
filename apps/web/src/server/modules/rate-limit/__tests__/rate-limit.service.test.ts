import { describe, expect, it } from 'vitest'

import { createRateLimitFingerprint } from '../rate-limit.service'

const fingerprint = (ipAddress: string | null) =>
  createRateLimitFingerprint({
    ipAddress,
    path: 'auth.email.login',
    userId: undefined,
  })

describe(createRateLimitFingerprint, () => {
  it('keys signed-in users by user id', () => {
    expect(
      createRateLimitFingerprint({
        ipAddress: '203.0.113.7',
        path: 'me.get',
        userId: 'user-1',
      })
    ).toBe('userId:user-1:me.get')
  })

  it('keys IPv4 clients by their full address', () => {
    expect(fingerprint('203.0.113.7')).toBe('ip:203.0.113.7:auth.email.login')
  })

  it('keys every address in an IPv6 /64 to the same bucket', () => {
    const a = fingerprint('2001:db8:aa:bb::1')
    const b = fingerprint('2001:0db8:00aa:00bb:ffff:ffff:ffff:ffff')

    expect(a).toBe('ip:2001_db8_aa_bb__/64:auth.email.login')
    expect(b).toBe(a)
    expect(fingerprint('2001:db8:aa:bc::1')).not.toBe(a)
  })

  it('expands a compressed prefix before cutting it to /64', () => {
    expect(fingerprint('2001:db8::1')).toBe(
      'ip:2001_db8_0_0__/64:auth.email.login'
    )
    expect(fingerprint('::1')).toBe('ip:0_0_0_0__/64:auth.email.login')
  })

  it('keeps IPv4-mapped IPv6 addresses whole', () => {
    expect(fingerprint('::ffff:203.0.113.7')).not.toBe(
      fingerprint('::ffff:203.0.113.8')
    )
  })

  it('puts requests without an address in one bucket', () => {
    expect(fingerprint(null)).toBe('ip:unknown:auth.email.login')
  })
})
