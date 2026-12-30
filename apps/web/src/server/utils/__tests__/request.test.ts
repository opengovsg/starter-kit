import { describe, expect, it } from 'vitest'

import { extractIpAddress } from '../request'

const headersWith = (entries: Record<string, string>) => new Headers(entries)

describe(extractIpAddress, () => {
  it('takes the entry the edge appended, not what the client prepended', () => {
    const headers = headersWith({
      'x-forwarded-for': '6.6.6.6, 203.0.113.7',
    })

    expect(extractIpAddress(headers, 1)).toBe('203.0.113.7')
  })

  it('counts trusted hops from the right', () => {
    const headers = headersWith({
      'x-forwarded-for': '6.6.6.6, 203.0.113.7, 10.0.0.2',
    })

    expect(extractIpAddress(headers, 2)).toBe('203.0.113.7')
  })

  it('ignores cf-connecting-ip and x-real-ip', () => {
    const headers = headersWith({
      'cf-connecting-ip': '6.6.6.6',
      'x-forwarded-for': '203.0.113.7',
      'x-real-ip': '7.7.7.7',
    })

    expect(extractIpAddress(headers, 1)).toBe('203.0.113.7')
  })

  it('returns null when fewer entries than trusted hops reached the app', () => {
    const headers = headersWith({ 'x-forwarded-for': '203.0.113.7' })

    expect(extractIpAddress(headers, 2)).toBeNull()
    expect(extractIpAddress(headersWith({}), 1)).toBeNull()
  })

  it.each(['unknown', 'not-an-ip', '', `1.2.3.4${'x'.repeat(5000)}`])(
    'returns null for the non-IP value %#',
    (value) => {
      const headers = headersWith({ 'x-forwarded-for': value })

      expect(extractIpAddress(headers, 1)).toBeNull()
    }
  )

  it('accepts IPv6 addresses', () => {
    const headers = headersWith({ 'x-forwarded-for': '2001:db8::1' })

    expect(extractIpAddress(headers, 1)).toBe('2001:db8::1')
  })
})
