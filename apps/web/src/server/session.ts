import { headers } from 'next/headers'

import { auth } from './auth'

export const getSession = async () => {
  const requestHeaders = await headers()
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
      await auth.api.signOut({ headers: requestHeaders })
    },
    sessionId: data?.session.id,
    userId: data?.user.id,
  }
}

export type Session = Awaited<ReturnType<typeof getSession>>
