import { headers } from 'next/headers'

import { db } from '@acme/db'

import { auth } from './auth'

export const getSessionFor = async (requestHeaders: Headers) => {
  const data = await auth.api.getSession({ headers: requestHeaders })

  return {
    /** Starts a session for the user and sets its cookie. Returns the session id. */
    create: async (userId: string) => {
      const { sessionId } = await auth.api.createSessionForUser({
        body: { userId },
        headers: requestHeaders,
      })

      return sessionId
    },
    /** Deletes the session row and clears its cookie. */
    destroy: async () => {
      // better-auth's signOut only logs a failed row delete, which would leave
      // the session usable while we report a logout. Delete it here first so a
      // failure throws, and the cookie survives for a retry.
      if (data) {
        await db.session.deleteMany({ where: { id: data.session.id } })
      }

      await auth.api.signOut({ headers: requestHeaders })
    },
    sessionId: data?.session.id,
    userId: data?.user.id,
  }
}

export const getSession = async () => {
  const requestHeaders = await headers()

  return await getSessionFor(requestHeaders)
}

export type Session = Awaited<ReturnType<typeof getSession>>
