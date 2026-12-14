import { describe, expect, it } from 'vitest'

import { extractIpAddress } from '../request'

const DEFAULT_CONFIG = { header: 'x-forwarded-for', hops: 1 }

describe(extractIpAddress, () => {
  it('ignores client-supplied entries on the left of x-forwarded-for', () => {
    const headers = new Headers({
      'x-forwarded-for': '6.6.6.6, 7.7.7.7,  1.2.3.4 ',
    })

    expect(extractIpAddress(headers, DEFAULT_CONFIG)).toBe('1.2.3.4')
  })

  it('picks the second entry from the right when hops is 2', () => {
    const headers = new Headers({
      'x-forwarded-for': '6.6.6.6, 1.2.3.4, 10.0.0.1',
    })

    expect(extractIpAddress(headers, { ...DEFAULT_CONFIG, hops: 2 })).toBe(
      '1.2.3.4'
    )
  })

  it('returns null when the header is missing or has too few entries', () => {
    expect(extractIpAddress(new Headers(), DEFAULT_CONFIG)).toBeNull()
    expect(
      extractIpAddress(new Headers({ 'x-forwarded-for': '1.2.3.4' }), {
        ...DEFAULT_CONFIG,
        hops: 2,
      })
    ).toBeNull()
  })

  it('ignores cf-connecting-ip with the default config', () => {
    const headers = new Headers({
      'cf-connecting-ip': '6.6.6.6',
      'x-forwarded-for': '1.2.3.4',
    })

    expect(extractIpAddress(headers, DEFAULT_CONFIG)).toBe('1.2.3.4')
    expect(
      extractIpAddress(
        new Headers({ 'cf-connecting-ip': '6.6.6.6' }),
        DEFAULT_CONFIG
      )
    ).toBeNull()
  })

  it('uses cf-connecting-ip when configured', () => {
    const headers = new Headers({
      'cf-connecting-ip': '1.2.3.4',
      'x-forwarded-for': '6.6.6.6',
    })

    expect(
      extractIpAddress(headers, { header: 'cf-connecting-ip', hops: 1 })
    ).toBe('1.2.3.4')
  })
})
