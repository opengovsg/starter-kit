import { expect } from '@playwright/test'

import { getVerificationTokenCount } from './verification-token.db'

export const expectVerificationTokenCount = async (
  email: string,
  count: number
) => {
  expect(await getVerificationTokenCount(email)).toBe(count)
}
