import { timingSafeEqual } from 'node:crypto'

import { customAlphabet } from 'nanoid'

import { hashToken } from './token-hash'

import { OTP_LENGTH, OTP_PREFIX_LENGTH } from '~/validators/auth'

// Alphabet space with ambiguous characters removed.
const OTP_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const OTP_PREFIX_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

export const createVfnToken = customAlphabet(OTP_ALPHABET, OTP_LENGTH)

export const createVfnPrefix = customAlphabet(
  OTP_PREFIX_ALPHABET,
  OTP_PREFIX_LENGTH
)

export const createVfnIdentifier = ({
  email,
  codeChallenge,
}: {
  email: string
  codeChallenge: string
}) =>
  // Use a JSON stringified array to avoid ambiguity, avoids string concatenation issues
  JSON.stringify([email, codeChallenge])

/**
 * The mailbox an address delivers to, for throttling. Mail servers such as
 * Microsoft 365 deliver `name+anything@domain` to `name@domain`, so each `+tag`
 * variant must share one budget.
 */
export const toMailbox = (email: string) => {
  const [local = '', domain = ''] = email.toLowerCase().split('@')
  const tagStart = local.indexOf('+')

  return `${tagStart === -1 ? local : local.slice(0, tagStart)}@${domain}`
}

const createTokenHash = async ({
  token,
  email,
  codeChallenge,
}: {
  token: string
  email: string
  codeChallenge: string
}) => {
  // email and codeChallenge are not private values, so we use them as a salt
  const identifier = createVfnIdentifier({ codeChallenge, email })

  // in theory we should generate a unique salt per entry, but this is sufficient for OTPs
  return await hashToken(token, identifier)
}

// extracted for testing
export const isValidToken = async ({
  token,
  email,
  hash,
  codeChallenge,
}: {
  token: string
  email: string
  hash: string
  codeChallenge: string
}) => {
  // Hashing errors are operational, so let them propagate instead of
  // reporting them to the user as an invalid OTP
  const submittedBuffer = Buffer.from(
    await createTokenHash({ codeChallenge, email, token })
  )

  try {
    const storedBuffer = Buffer.from(hash)

    if (storedBuffer.length !== submittedBuffer.length) {
      // Don't throw error on length mismatch to prevent timing attacks
      timingSafeEqual(submittedBuffer, submittedBuffer)

      return false
    }

    return timingSafeEqual(storedBuffer, submittedBuffer)
  } catch {
    // In case of any other error, return false
    return false
  }
}

// extracted for testing
export const createAuthToken = async ({
  email,
  codeChallenge,
}: {
  email: string
  codeChallenge: string
}) => {
  const token = createVfnToken()
  const hashedToken = await createTokenHash({ codeChallenge, email, token })

  return {
    hashedToken,
    token,
  }
}
