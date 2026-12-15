import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { Role } from '~tests/e2e/helpers/auth'
import { storageStateFor, TEST_EMAILS } from '~tests/e2e/helpers/auth'

import { db } from '@acme/db'

import { auth } from '~/server/auth'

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

  // Creates a real session row and returns the cookie the app would set.
  const { headers } = await auth.api.createSessionForUser({
    body: { userId: user.id },
    returnHeaders: true,
  })

  const [cookie, ...attributes] = (headers.getSetCookie()[0] ?? '').split('; ')
  const separator = cookie?.indexOf('=') ?? -1

  if (cookie === undefined || separator === -1) {
    throw new Error('better-auth did not set a session cookie')
  }

  const maxAge = attributes
    .find((attribute) => attribute.startsWith('Max-Age='))
    ?.slice('Max-Age='.length)

  const storageState = {
    cookies: [
      {
        domain: new URL(baseURL).hostname,
        expires: Math.floor(Date.now() / 1000) + Number(maxAge),
        httpOnly: true,
        name: cookie.slice(0, separator),
        path: '/',
        sameSite: 'Lax' as const,
        secure: attributes.includes('Secure'),
        value: cookie.slice(separator + 1),
      },
    ],
    origins: [],
  }

  const file = storageStateFor(role)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(storageState, null, 2))
}
