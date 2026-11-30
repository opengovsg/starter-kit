import { db } from '@acme/db'

import { getLatestVerificationIdentifier } from './verification-token.db'

import { hashToken } from '~/server/modules/auth/token-hash'

const latestIdentifier = async (email: string) => {
  const identifier = await getLatestVerificationIdentifier(email)

  if (identifier === undefined) {
    throw new Error(`No verification token for ${email}`)
  }

  return identifier
}

export const setKnownOtp = async (email: string) => {
  const otp = 'ABCDEFGH'
  const identifier = await latestIdentifier(email)

  await db.verificationToken.update({
    data: { token: hashToken(otp, identifier) },
    where: { identifier },
  })

  return otp
}

export const expireVerificationToken = async (email: string) => {
  const identifier = await latestIdentifier(email)

  await db.verificationToken.update({
    data: { issuedAt: new Date('2000-01-01T00:00:00.000Z') },
    where: { identifier },
  })
}
