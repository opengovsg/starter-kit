import type { BinaryLike } from 'node:crypto'
import { scrypt } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync: (
  password: BinaryLike,
  salt: BinaryLike,
  keylen: number
) => Promise<Buffer> = promisify(scrypt)

export const hashToken = async (token: string, identifier: string) => {
  const derivedKey = await scryptAsync(token, identifier, 64)

  return derivedKey.toString('base64')
}
