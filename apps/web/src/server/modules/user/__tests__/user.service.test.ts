import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { resetTables } from '~tests/db/utils'

import type { Logger } from '@acme/logging'

import { db } from '@acme/db'

import { AccountProvider } from '../../auth/auth.constants'
import { getUserById, loginUserByEmail } from '../user.service'

// Minimal Logger stub capturing the self-signup audit call.
const makeAuditLoggerStub = () => {
  const accountCreated = vi.fn<(input: { targetUserId: string }) => void>()
  const logger = mockDeep<Logger>()
  logger.withBindings.mockReturnThis()
  logger.audit.userManagement.accountCreated.mockImplementation(accountCreated)

  return { accountCreated, logger }
}

describe('user.service', () => {
  beforeEach(async () => {
    await resetTables(['VerificationToken', 'User', 'Account'])
  })

  describe(loginUserByEmail, () => {
    it('should create a new user and account for a new email', async () => {
      const email = 'newuser@example.com'

      const user = await loginUserByEmail(email)

      expect(user).toMatchObject({
        email,
        id: expect.any(String),
      })

      // Verify user was created in database
      const dbUser = await db.user.findUnique({
        select: { email: true },
        where: { email },
      })

      expect(dbUser).toBeDefined()
      expect(dbUser?.email).toBe(email)

      // Verify account was created
      const account = await db.account.findFirst({
        where: {
          providerId: AccountProvider.Email,
          userId: user.id,
        },
      })

      expect(account).toStrictEqual(
        expect.objectContaining({
          accountId: email,
        })
      )
    })

    it('should emit accountCreated audit only for a first-time (new) user', async () => {
      const email = 'signup@example.com'
      const { logger, accountCreated } = makeAuditLoggerStub()

      const user = await loginUserByEmail(email, logger)

      expect(accountCreated).toHaveBeenCalledOnce()
      expect(accountCreated).toHaveBeenCalledWith({ targetUserId: user.id })

      // A returning login must not re-emit the signup event.
      await loginUserByEmail(email, logger)

      expect(accountCreated).toHaveBeenCalledOnce()
    })

    it('should parse and store the name from email address', async () => {
      const email = 'john.doe@example.com'

      const user = await loginUserByEmail(email)

      expect(user.email).toBe(email)
      // When there's no name in the email format, name should be null or undefined
      expect(user.name).toBeNull()
    })

    it('should return existing user when upserting with same email', async () => {
      const email = 'existing@example.com'

      // First upsert
      const user1 = await loginUserByEmail(email)

      // Second upsert with same email
      const user2 = await loginUserByEmail(email)

      // Should be the same user
      expect(user1.id).toBe(user2.id)
      expect(user1.email).toBe(user2.email)

      // Should only have one user in database
      const users = await db.user.findMany({
        select: { id: true },
        where: { email },
      })

      expect(users).toHaveLength(1)
    })

    it('should return existing account when upserting with same email', async () => {
      const email = 'existing@example.com'

      // First upsert
      const user1 = await loginUserByEmail(email)

      // Second upsert with same email
      await loginUserByEmail(email)

      // Should only have one account in database
      const accounts = await db.account.findMany({
        where: {
          providerId: AccountProvider.Email,
          userId: user1.id,
        },
      })

      expect(accounts).toHaveLength(1)
    })

    it('should normalize whitespace and case so they map to one user', async () => {
      const user1 = await loginUserByEmail('  Mixed.Case@Example.com ')
      const user2 = await loginUserByEmail('mixed.case@example.com')

      expect(user1.id).toBe(user2.id)
      expect(user1.email).toBe('mixed.case@example.com')
      await expect(
        db.account.count({ where: { userId: user1.id } })
      ).resolves.toBe(1)
    })

    it('should throw error for invalid email address', async () => {
      const invalidEmail = 'not-an-email'

      await expect(loginUserByEmail(invalidEmail)).rejects.toThrow(
        'Invalid email address'
      )
    })

    it('should throw error for group email addresses', async () => {
      const groupEmail = 'Group Name: user1@example.com, user2@example.com;'

      await expect(loginUserByEmail(groupEmail)).rejects.toThrow(
        'Invalid email address'
      )
    })

    it('should handle email addresses without names', async () => {
      const email = 'simple@example.com'

      const user = await loginUserByEmail(email)

      expect(user.email).toBe(email)
      expect(user.name).toBeNull()
    })

    it('should handle email addresses with special characters', async () => {
      const email = 'user+tag@example.com'

      const user = await loginUserByEmail(email)

      expect(user.email).toBe(email)
      expect(user.id).not.toHaveLength(0)

      const account = await db.account.findFirst({
        where: {
          providerId: AccountProvider.Email,
          userId: user.id,
        },
      })

      expect(account?.accountId).toBe(email)
    })

    it('should create user and account in a transaction', async () => {
      const email = 'transaction@example.com'

      const user = await loginUserByEmail(email)

      // Both user and account should exist
      const dbUser = await db.user.findUnique({
        select: { id: true },
        where: { email },
      })

      const account = await db.account.findFirst({
        where: {
          providerId: AccountProvider.Email,
          userId: user.id,
        },
      })

      expect(dbUser).toBeDefined()
      expect(account).toBeDefined()
      expect(account?.userId).toBe(user.id)
    })

    it('should handle multiple different users', async () => {
      const emails = [
        'user1@example.com',
        'user2@example.com',
        'user3@example.com',
      ]

      const users = await Promise.all(
        emails.map(async (email) => await loginUserByEmail(email))
      )

      // All users should have unique IDs
      const userIds = users.map((u) => u.id)
      const uniqueIds = new Set(userIds)

      expect(uniqueIds.size).toBe(emails.length)

      expect(users.map((user) => user.email)).toStrictEqual(emails)

      const accountCounts = await Promise.all(
        users.map(
          async (user) =>
            await db.account.count({
              where: {
                providerId: AccountProvider.Email,
                userId: user.id,
              },
            })
        )
      )

      expect(accountCounts).toStrictEqual(emails.map(() => 1))
    })

    it('should preserve user data on subsequent upserts', async () => {
      const email = 'preserve@example.com'

      // First upsert
      const user1 = await loginUserByEmail(email)

      // Manually update user data
      await db.user.update({
        data: { image: 'https://example.com/avatar.jpg' },
        select: { id: true },
        where: { id: user1.id },
      })

      // Second upsert
      const user2 = await loginUserByEmail(email)

      // Data should be preserved
      expect(user2.id).toBe(user1.id)
      expect(user2.image).toBe('https://example.com/avatar.jpg')
    })

    it('should use Email provider constant for account creation', async () => {
      const email = 'provider@example.com'

      const user = await loginUserByEmail(email)

      const account = await db.account.findFirst({
        where: {
          userId: user.id,
        },
      })

      expect(account?.providerId).toBe(AccountProvider.Email)
      expect(account?.providerId).toBe('email')
    })
  })

  describe(getUserById, () => {
    it('should return user when user exists', async () => {
      const email = 'getuser@example.com'

      const createdUser = await db.user.create({
        data: { email, name: 'Test user' },
        select: { id: true },
      })

      const user = await getUserById(createdUser.id)

      expect(user).toStrictEqual({
        email,
        id: createdUser.id,
        image: null,
        name: 'Test user',
      })
    })

    it('should return null when user does not exist', async () => {
      const nonExistentId = 'non-existent-user-id'

      const user = await getUserById(nonExistentId)

      expect(user).toBeNull()
    })
  })
})
