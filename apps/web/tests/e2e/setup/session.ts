import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { sealData } from 'iron-session'
import type { Role } from '~tests/e2e/helpers/auth'
import { storageStateFor, TEST_EMAILS } from '~tests/e2e/helpers/auth'

import { db } from '@acme/db'

import type { SessionData } from '~/server/session-options'
import { hashSessionId, sessionOptions } from '~/server/session-options'

export const mintStorageState = async ({
  role,
  baseURL,
}: {
  role: Role
  baseURL: string
}) => {
  const user = await db.user.findUniqueOrThrow({
    select: { id: true },
    where: { email: TEST_EMAILS[role] },
  })

  const sessionId = randomBytes(32).toString('base64url')

  await db.session.create({
    data: {
      expiresAt: new Date(Date.now() + sessionOptions.ttl * 1000),
      id: hashSessionId(sessionId),
      userId: user.id,
    },
  })

  const session: SessionData = { sessionId, userId: user.id }

  const value = await sealData(session, {
    password: sessionOptions.password,
    ttl: sessionOptions.ttl,
  })

  const url = new URL(baseURL)

  const storageState = {
    cookies: [
      {
        domain: url.hostname,
        expires: Math.floor(Date.now() / 1000) + sessionOptions.ttl,
        httpOnly: true,
        name: sessionOptions.cookieName,
        path: '/',
        sameSite: 'Lax' as const,
        secure: url.protocol === 'https:',
        value,
      },
    ],
    origins: [],
  }

  const file = storageStateFor(role)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(storageState, null, 2))
}
