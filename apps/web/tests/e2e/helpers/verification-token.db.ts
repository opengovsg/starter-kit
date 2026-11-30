import { db } from '@acme/db'

const emailKeyPrefix = (email: string) =>
  `${JSON.stringify([email]).slice(0, -1)},`

export const getVerificationTokenCount = async (email: string) =>
  await db.verificationToken.count({
    where: { identifier: { startsWith: emailKeyPrefix(email) } },
  })

export const getLatestVerificationIdentifier = async (email: string) => {
  const token = await db.verificationToken.findFirst({
    orderBy: { issuedAt: 'desc' },
    select: { identifier: true },
    where: { identifier: { startsWith: emailKeyPrefix(email) } },
  })

  return token?.identifier
}
