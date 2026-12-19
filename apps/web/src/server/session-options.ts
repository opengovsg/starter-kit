import type { SessionOptions } from 'iron-session'

import { env } from '~/env'

export interface SessionData {
  userId?: string
  sessionId?: string
}

const secure = env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test'

export const sessionOptions = {
  // `__Host-` makes browsers reject the cookie unless it is Secure, has
  // Path=/ and no Domain, so a sibling subdomain cannot plant or shadow it.
  // Browsers drop `__Host-` cookies without Secure, so plain-http local dev
  // keeps the unprefixed name.
  cookieName: secure ? '__Host-auth.session-token' : 'auth.session-token',
  cookieOptions: {
    httpOnly: true,
    path: '/',
    sameSite: 'lax',
    secure,
  },
  password: {
    '1': env.SESSION_SECRET,
    // When you provide multiple passwords then all of them will be used to decrypt the cookie.
    // But only the most recent (= highest key, e.g. 2) password will be used to encrypt the cookie.
    // This allows password rotation.
  },
  ttl: 60 * 60 * 24 * 7,
} satisfies SessionOptions
