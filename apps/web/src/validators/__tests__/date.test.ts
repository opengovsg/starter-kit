import { describe, expect, it } from 'vitest'

import { dateInput } from '../date'

describe('tRPC date input', () => {
  it('turns the ISO string a client sends into the same Date', () => {
    const sent = new Date('2026-12-30T04:05:06.789Z')

    expect(dateInput.parse(sent.toISOString())).toStrictEqual(sent)
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['an empty string', ''],
    ['a number', 0],
    ['a boolean', true],
    ['a date with no time', '2026-12-30'],
    ['a time with no zone', '2026-12-30T04:05:06'],
    ['a day that does not exist', '2026-02-30T00:00:00.000Z'],
    ['free text', 'tomorrow'],
  ])('rejects %s', (_, value) => {
    expect(dateInput.safeParse(value).success).toBeFalsy()
  })
})
