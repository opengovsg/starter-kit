import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetTables } from '~tests/db/utils'

import { db } from '@acme/db'

import { auth } from '~/server/auth'
import { getSessionFor } from '~/server/session'

const signIn = async () => {
  const user = await db.user.create({
    data: { email: 'test@example.com' },
    select: { id: true },
  })

  const { headers, response } = await auth.api.createSessionForUser({
    body: { userId: user.id },
    returnHeaders: true,
  })

  const setCookie = headers.getSetCookie()[0] ?? ''

  return {
    requestHeaders: new Headers({
      cookie: setCookie.slice(0, setCookie.indexOf(';')),
    }),
    sessionId: response.sessionId,
    setCookie,
    userId: user.id,
  }
}

const loadSessionCookie = async (nodeEnv: string) => {
  vi.stubEnv('NODE_ENV', nodeEnv)
  vi.resetModules()
  const { auth: freshAuth } = await import('~/server/auth')
  const { authCookies } = await freshAuth.$context

  return authCookies.sessionToken
}

describe('auth sessions', () => {
  beforeEach(async () => {
    await resetTables(['User', 'Session'])
  })

  it('sets an HttpOnly, SameSite=Lax session cookie', async () => {
    const { setCookie } = await signIn()

    expect(setCookie.startsWith('auth.session-token=')).toBeTruthy()
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Lax')
  })

  it('resolves the session from its cookie until signed out', async () => {
    const { requestHeaders, sessionId, userId } = await signIn()

    const session = await auth.api.getSession({ headers: requestHeaders })

    expect(session?.user.id).toBe(userId)
    expect(session?.session.id).toBe(sessionId)

    await auth.api.signOut({ headers: requestHeaders })

    await expect(db.session.count()).resolves.toBe(0)
    await expect(
      auth.api.getSession({ headers: requestHeaders })
    ).resolves.toBeNull()
  })

  it('fails the logout when the session row cannot be deleted', async () => {
    const { requestHeaders } = await signIn()
    const session = await getSessionFor(requestHeaders)
    vi.spyOn(db.session, 'deleteMany').mockRejectedValueOnce(new Error('db'))

    await expect(session.destroy()).rejects.toThrow('db')
    await expect(
      auth.api.getSession({ headers: requestHeaders })
    ).resolves.not.toBeNull()
  })

  it('does not extend the session when it is used', async () => {
    const { requestHeaders, sessionId } = await signIn()
    // Old enough that better-auth would refresh it if refresh were on.
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000)
    await db.session.update({ data: { expiresAt }, where: { id: sessionId } })

    await auth.api.getSession({ headers: requestHeaders })

    await expect(
      db.session.findUnique({
        select: { expiresAt: true },
        where: { id: sessionId },
      })
    ).resolves.toStrictEqual({ expiresAt })
  })

  it('rejects a cookie whose signature was tampered with', async () => {
    const { requestHeaders } = await signIn()
    requestHeaders.set('cookie', `${requestHeaders.get('cookie')}x`)

    await expect(
      auth.api.getSession({ headers: requestHeaders })
    ).resolves.toBeNull()
  })

  it('records the client IP from the trusted proxy hop, not the spoofable one', async () => {
    const user = await db.user.create({
      data: { email: 'test@example.com' },
      select: { id: true },
    })

    await auth.api.createSessionForUser({
      body: { userId: user.id },
      headers: new Headers({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7' }),
    })

    await expect(
      db.session.findFirst({ select: { ipAddress: true } })
    ).resolves.toStrictEqual({ ipAddress: '203.0.113.7' })
  })

  it('does not create a session for an unknown user', async () => {
    await expect(
      auth.api.createSessionForUser({ body: { userId: 'missing' } })
    ).rejects.toMatchObject({ status: 'BAD_REQUEST' })

    await expect(db.session.count()).resolves.toBe(0)
  })
})

describe('session cookie', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('uses a __Host- cookie that browsers will accept in production', async () => {
    const { attributes, name } = await loadSessionCookie('production')

    expect(name).toBe('__Host-auth.session-token')
    // Browsers drop a __Host- cookie unless it is Secure, Path=/ and has no Domain.
    expect(attributes).toMatchObject({
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: true,
    })
    expect(attributes).not.toHaveProperty('domain')
  })

  it.each(['development', 'test'])(
    'falls back to an unprefixed, non-Secure cookie in %s',
    async (nodeEnv) => {
      const { attributes, name } = await loadSessionCookie(nodeEnv)

      expect(name).toBe('auth.session-token')
      expect(attributes).toMatchObject({
        httpOnly: true,
        path: '/',
        sameSite: 'lax',
        secure: false,
      })
    }
  )
})
