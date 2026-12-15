import { z } from 'zod'

import { govEmailSchema } from './email'

export const OTP_LENGTH = 8
export const OTP_PREFIX_LENGTH = 3

// Per-recipient OTP issuance limits, so no one can mail-bomb an address
export const OTP_RESEND_COOLDOWN_SECONDS = 60
export const OTP_MAX_PER_WINDOW = 5
export const OTP_WINDOW_SECONDS = 60 * 60

// max length as per RFC 7636
export const PKCE_LENGTH = 128

export const PKCE_VERIFIER_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'

export const emailSignInSchema = z.object({
  codeChallenge: z.hash('sha256', {
    enc: 'base64url',
    error: 'Must be a valid base64url-encoded SHA-256 hash (32 bytes)',
  }),
  email: govEmailSchema,
})

export const emailVerifyOtpSchema = z.object({
  codeVerifier: z.string().length(PKCE_LENGTH),
  email: govEmailSchema,
  token: z
    .string()
    .trim()
    .min(1, 'OTP is required.')
    .length(OTP_LENGTH, `Please enter a ${OTP_LENGTH} character OTP.`),
})
