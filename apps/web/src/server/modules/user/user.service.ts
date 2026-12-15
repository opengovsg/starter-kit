import { createEmailSchema } from '@opengovsg/validators/email'

import type { Logger } from '@acme/logging'

import { db } from '@acme/db'

import { AccountProvider } from '../auth/auth.constants'
import { defaultUserSelect } from './user.select'

const emailAddressSchema = createEmailSchema()

export const loginUserByEmail = async (rawEmail: string, logger?: Logger) => {
  // Normalize here so every caller stores the same trimmed, lowercased address
  const parsed = emailAddressSchema.safeParse(rawEmail.toLowerCase())

  if (!parsed.success) {
    throw new Error('Invalid email address')
  }

  const email = parsed.data

  const { loggedInUser, isNewUser } = await db.$transaction(async (tx) => {
    const [existing, transactionUser] = await Promise.all([
      tx.user.findUnique({
        select: { id: true },
        where: { email },
      }),
      tx.user.upsert({
        create: {
          email,
          emailVerified: true,
          lastLogin: new Date(),
        },
        select: defaultUserSelect,
        update: {
          emailVerified: true,
          lastLogin: new Date(),
        },
        where: { email },
      }),
    ])

    await tx.account.upsert({
      create: {
        accountId: email,
        providerId: AccountProvider.Email,
        userId: transactionUser.id,
      },
      update: {},
      where: {
        providerId_accountId: {
          accountId: email,
          providerId: AccountProvider.Email,
        },
      },
    })

    // isNewUser is read at READ COMMITTED, so two concurrent first-ever logins
    // for the same email can both see "no user" and each emit accountCreated
    // once. Unreachable in the OTP flow (needs two valid OTPs submitted in the
    // same instant) and a duplicate audit line dedupes at the sink. If a flow
    // makes this reachable, take a pg advisory lock or use SERIALIZABLE + retry.
    return { isNewUser: !existing, loggedInUser: transactionUser }
  })

  // A first email login is a self-signup: the acting user is the account just
  // created, so bind user_id before emitting to attribute the actor (== target).
  if (isNewUser) {
    logger
      ?.withBindings({ userId: loggedInUser.id })
      .audit.userManagement.accountCreated({ targetUserId: loggedInUser.id })
  }

  return loggedInUser
}

export const getUserById = async (userId: string) =>
  await db.user.findUnique({
    select: defaultUserSelect,
    where: { id: userId },
  })
