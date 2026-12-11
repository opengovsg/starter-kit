import { describe, expect, it } from 'vitest'

import { govEmailSchema } from '~/validators/email'

describe('.gov.sg email validation', () => {
  it.each([
    ['gov.sg', 'user@gov.sg', 'user@gov.sg'],
    ['subdomain', 'user@open.gov.sg', 'user@open.gov.sg'],
    ['uppercase and whitespace', '  User@Open.GOV.SG ', 'user@open.gov.sg'],
  ])('should accept %s', (_, input, expected) => {
    expect(govEmailSchema.parse(input)).toBe(expected)
  })

  it.each([
    ['lookalike domain', 'user@evilgov.sg'],
    ['gov.sg as a subdomain', 'user@gov.sg.evil.com'],
    ['non-gov domain', 'user@gmail.com'],
  ])('should reject %s', (_, input) => {
    expect(govEmailSchema.safeParse(input).success).toBeFalsy()
  })
})
