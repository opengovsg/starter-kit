import { cookies } from 'next/headers'

import type { IronSession } from 'iron-session'
import { getIronSession } from 'iron-session'

import { db } from '@acme/db'

import type { SessionData } from './session-options'
import { hashSessionId, sessionOptions } from './session-options'

export const getSession = async () => {
  const cookieStore = await cookies()

  return await getIronSession<SessionData>(cookieStore, sessionOptions)
}

/**
 * Returns the session only if its `sessionId` matches an unexpired DB row, with
 * `userId` taken from that row. The cookie's own `userId` is just a label for
 * logs and rate limiting; never use it for access decisions.
 *
 * Destroys the cookie when there is no valid row.
 */
export const getAuthedSession = async (
  ironSession?: IronSession<SessionData>
) => {
  const session = ironSession ?? (await getSession())

  const row =
    session.sessionId === undefined || session.sessionId === ''
      ? null
      : await db.session.findUnique({
          select: { userId: true },
          where: {
            expiresAt: { gt: new Date() },
            id: hashSessionId(session.sessionId),
          },
        })

  if (row === null) {
    try {
      session.destroy()
    } catch {
      // Server Components can't write cookies. The cookie is useless without
      // its row, and the next login or logout overwrites it.
    }

    return null
  }

  return { session, userId: row.userId }
}

/**
 * Deletes the session's row (if any) and clears its cookie.
 */
export const destroySession = async (session: IronSession<SessionData>) => {
  if (session.sessionId !== undefined && session.sessionId !== '') {
    await db.session.deleteMany({
      where: { id: hashSessionId(session.sessionId) },
    })
  }

  session.destroy()
}

/**
 * Signs the user out everywhere by deleting all of their sessions.
 */
export const revokeAllSessions = async (userId: string) =>
  await db.session.deleteMany({ where: { userId } })
