import { db } from '@acme/db'

import { hashToken } from '~/server/modules/auth/token-hash'

export const setKnownOtp = async (email: string) => {
  const otp = 'ABCDEFGH'

  const { identifier } = await db.verificationToken.findFirstOrThrow({
    orderBy: { issuedAt: 'desc' },
    select: { identifier: true },
    where: { email },
  })

  await db.verificationToken.update({
    data: { token: await hashToken(otp, identifier) },
    where: { identifier },
  })

  return otp
}
