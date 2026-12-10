import { beforeEach, describe, expect, it } from 'vitest'
import { resetTables } from '~tests/db/utils'
import {
  createTestCaller,
  createTestContext,
  createTestSession,
} from '~tests/trpc'

import { db } from '@acme/db'

import { revokeAllSessions } from '../session'
import { hashSessionId } from '../session-options'

const createUser = async (email = 'user@example.com') =>
  await db.user.create({ data: { email }, select: { id: true } })

describe('server-side sessions', () => {
  beforeEach(async () => {
    await resetTables(['User', 'Session'])
  })

  it('authorizes a cookie whose session row is valid', async () => {
    const user = await createUser()

    const caller = createTestCaller(
      createTestContext({ session: await createTestSession(user.id) })
    )

    await expect(caller.me.get()).resolves.toMatchObject({ id: user.id })
  })

  it('rejects a cookie whose session row has expired', async () => {
    const user = await createUser()

    const ctx = createTestContext({
      session: await createTestSession(user.id, new Date(Date.now() - 1000)),
    })

    await expect(createTestCaller(ctx).me.get()).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    })
    expect(ctx.session.destroy).toHaveBeenCalledWith()
  })

  it('rejects a cookie whose session row was deleted', async () => {
    const user = await createUser()
    const session = await createTestSession(user.id)
    await db.session.deleteMany()

    await expect(
      createTestCaller(createTestContext({ session })).me.get()
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('takes userId from the session row, not the cookie', async () => {
    const owner = await createUser()
    const other = await createUser('other@example.com')
    const session = await createTestSession(owner.id)

    const result = await createTestCaller(
      createTestContext({ session: { ...session, userId: other.id } })
    ).me.get()

    expect(result?.id).toBe(owner.id)
  })

  it('deletes the session row on logout', async () => {
    const user = await createUser()
    const session = await createTestSession(user.id)
    const ctx = createTestContext({ session })

    await createTestCaller(ctx).auth.logout()

    await expect(
      db.session.findUnique({
        where: { id: hashSessionId(session.sessionId ?? '') },
      })
    ).resolves.toBeNull()
    expect(ctx.session.destroy).toHaveBeenCalledWith()
  })

  it('revokeAllSessions kills every session of the user only', async () => {
    const user = await createUser()
    const other = await createUser('other@example.com')

    const sessions = [
      await createTestSession(user.id),
      await createTestSession(user.id),
    ]

    const otherSession = await createTestSession(other.id)

    await revokeAllSessions(user.id)

    for (const session of sessions) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- tiny fixed list
      await expect(
        createTestCaller(createTestContext({ session })).me.get()
      ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    }

    await expect(
      createTestCaller(createTestContext({ session: otherSession })).me.get()
    ).resolves.toMatchObject({ id: other.id })
  })
})
