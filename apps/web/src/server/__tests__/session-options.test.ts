import { afterEach, describe, expect, it, vi } from 'vitest'
import { reloadVarlockEnv } from '~tests/varlock-setup'

const loadSessionOptions = async (nodeEnv: string) => {
  vi.stubEnv('NODE_ENV', nodeEnv)
  reloadVarlockEnv()
  vi.resetModules()
  const { sessionOptions } = await import('../session-options')

  return sessionOptions
}

describe('sessionOptions', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    reloadVarlockEnv()
  })

  it('uses a __Host- cookie that browsers will accept in production', async () => {
    const { cookieName, cookieOptions } = await loadSessionOptions('production')

    expect(cookieName).toBe('__Host-auth.session-token')
    // Browsers drop a __Host- cookie unless it is Secure, Path=/ and has no Domain.
    expect(cookieOptions).toStrictEqual({
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: true,
    })
  })

  it.each(['development', 'test'])(
    'falls back to an unprefixed, non-Secure cookie in %s',
    async (nodeEnv) => {
      const { cookieName, cookieOptions } = await loadSessionOptions(nodeEnv)

      expect(cookieName).toBe('auth.session-token')
      expect(cookieOptions).toStrictEqual({
        httpOnly: true,
        path: '/',
        sameSite: 'lax',
        secure: false,
      })
    }
  )
})
