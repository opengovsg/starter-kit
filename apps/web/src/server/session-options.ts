import { createHash } from 'node:crypto'

import type { SessionOptions } from 'iron-session'

import { env } from '~/env'

export interface SessionData {
  // Label only (logs, rate-limit key). Access is granted by sessionId's DB row.
  userId?: string
  // Random secret; its SHA-256 is the Session row id.
  sessionId?: string
}

export const sessionOptions = {
  cookieName: 'auth.session-token',
  cookieOptions: {
    secure: env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test',
  },
  password: {
    '1': env.SESSION_SECRET,
    // When you provide multiple passwords then all of them will be used to decrypt the cookie.
    // But only the most recent (= highest key, e.g. 2) password will be used to encrypt the cookie.
    // This allows password rotation.
  },
  ttl: 60 * 60 * 24 * 7,
} satisfies SessionOptions

/**
 * The DB row id for a session. The raw id only lives in the sealed cookie, so a
 * leaked row (or log line) can't be replayed as a cookie.
 */
export const hashSessionId = (sessionId: string) =>
  createHash('sha256').update(sessionId).digest('base64url')
