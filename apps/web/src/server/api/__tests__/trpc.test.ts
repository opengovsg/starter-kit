import { TRPCError } from '@trpc/server'
import { serialize, stringify } from 'superjson'
import { describe, expect, it } from 'vitest'

import { createTRPCRouter } from '../trpc'

const isObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null

const inputTransformer = createTRPCRouter({})._def._config.transformer.input

const LONG = 'a'.repeat(1_000_000)

describe('tRPC input deserialize', () => {
  it('rejects a Set built to make superjson quadratic, before walking it', () => {
    const n = 8000

    const payload = {
      json: Array.from({ length: n }, () => []),
      meta: {
        referentialEqualities: {
          0: Array.from({ length: n }, (_, i) => String(n - 1 - i)),
        },
        values: ['set'],
      },
    }

    const start = performance.now()

    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow(TRPCError)
    expect(performance.now() - start).toBeLessThan(100)
  })

  it('rejects a deep annotation path with many children, before walking it', () => {
    const children = Object.fromEntries(
      Array.from({ length: 2000 }, (_, i) => [i, ['undefined']])
    )

    const payload = {
      json: {},
      meta: {
        values: {
          [Array.from({ length: 20_000 }).fill('a').join('.')]: [
            'undefined',
            children,
          ],
        },
      },
    }

    const start = performance.now()

    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow('Input is too complex')
    expect(performance.now() - start).toBeLessThan(100)
  })

  it('rejects too many annotation nodes', () => {
    const value = Array.from({ length: 10_001 }, () => ({ x: undefined }))

    expect(() => {
      inputTransformer.deserialize(serialize(value))
    }).toThrow('Input is too complex')
  })

  // 'undefined' accepts any value, so only the no-children rule can reject.
  it.each([
    ['an object', { a: ['undefined', { 0: ['Date'] }] }],
    ['an array', { a: ['undefined', [['Date']]] }],
  ])('rejects children given as %s under a typed annotation', (_l, values) => {
    const payload = {
      json: { a: ['2020-01-01T00:00:00.000Z'] },
      meta: { v: 1, values },
    }

    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow('Input has an invalid annotation')
  })

  it.each([
    ['root Set', new Set([1])],
    ['nested Map', { a: [{ m: new Map([[1, 2]]) }] }],
  ])('rejects a %s', (_label, value) => {
    expect(() => {
      inputTransformer.deserialize(serialize(value))
    }).toThrow('Input contains an unsupported type')
  })

  it.each([
    [
      'root {length:n} typed-array',
      {
        json: { length: 1_000_000 },
        meta: { values: [['typed-array', 'Float64Array']] },
      },
    ],
    [
      'numeric length typed-array',
      {
        json: 1_000_000,
        meta: { values: [['typed-array', 'Float64Array']] },
      },
    ],
    [
      'nested typed-array',
      {
        json: { buf: { length: 1_000_000 } },
        meta: { values: { buf: [['typed-array', 'Uint8Array']] } },
      },
    ],
  ])('does not allocate a %s', (_label, payload) => {
    const start = performance.now()

    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow(TRPCError)
    expect(performance.now() - start).toBeLessThan(100)
  })

  it.each([
    ['Float64Array', new Float64Array([1, Number.NaN, -0])],
    ['BigInt64Array', { a: [new BigInt64Array([1n, -2n])] }],
    ['special numbers', [Number.NaN, Number.POSITIVE_INFINITY, -0]],
  ])('still restores a %s', (_label, value) => {
    expect(inputTransformer.deserialize(serialize(value))).toStrictEqual(value)
  })

  it.each(['00', '0x0', '0e0', ' 0', '+0'])(
    'rejects the non-canonical array index %j',
    (key) => {
      const payload = {
        json: { a: ['2020-01-01T00:00:00.000Z'] },
        meta: { v: 1, values: { a: { [key]: ['Date'] } } },
      }

      expect(() => {
        inputTransformer.deserialize(payload)
      }).toThrow('Input has an invalid annotation')
    }
  )

  it('rejects one path split across annotation levels twice', () => {
    const payload = {
      json: { a: { b: '2020-01-01T00:00:00.000Z' } },
      meta: { v: 1, values: { 'a.b': ['Date'], a: { b: ['Date'] } } },
    }

    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow('Input has an invalid annotation')
  })

  it('rejects thousands of annotations on one large string in milliseconds', () => {
    // Every key reads as index 0 through +key.
    const spellings = Array.from({ length: 10_000 }, (_, i) => `0e${i}`)

    const payload = {
      json: { a: [`http://a.com/${LONG}`] },
      meta: {
        v: 1,
        values: { a: Object.fromEntries(spellings.map((s) => [s, ['URL']])) },
      },
    }

    const start = performance.now()

    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow(TRPCError)
    expect(performance.now() - start).toBeLessThan(100)
  })

  it.each([
    ['URL', { json: 'http://a.com', meta: { values: ['URL'] } }],
    ['regexp', { json: '/a/', meta: { values: ['regexp'] } }],
    ['Error', { json: { message: 'x' }, meta: { values: ['Error'] } }],
    ['class', { json: {}, meta: { values: [['class', 'X']] } }],
  ])('rejects a %s annotation', (_label, payload) => {
    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow('Input contains an unsupported type')
  })

  it.each([
    [
      'oversized bigint',
      { json: '9'.repeat(1001), meta: { values: ['bigint'] } },
    ],
    [
      'oversized typed-array element',
      {
        json: ['9'.repeat(1001)],
        meta: { values: [['typed-array', 'BigInt64Array']] },
      },
    ],
    ['non-string Date', { json: [LONG], meta: { values: ['Date'] } }],
    ['missing key', { json: {}, meta: { values: { a: ['undefined'] } } }],
    [
      'path through a string',
      { json: { a: 'x' }, meta: { values: { 'a.length': ['undefined'] } } },
    ],
  ])('rejects an annotation on a %s', (_label, payload) => {
    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow('Input has an invalid annotation')
  })

  it.each([null, undefined, 1, 'x', []])(
    'rejects a %j body as a bad request, not a server error',
    (body) => {
      expect(() => {
        inputTransformer.deserialize(body)
      }).toThrow(expect.objectContaining({ code: 'BAD_REQUEST' }))
    }
  )

  it.each([
    ['string', 'x'.repeat(1_000_000)],
    ['array', Array.from({ length: 1_000_000 }).fill(0)],
  ])('ignores a large %s meta without copying it', (_label, meta) => {
    const start = performance.now()

    expect(inputTransformer.deserialize({ json: 1, meta })).toBe(1)
    expect(performance.now() - start).toBeLessThan(100)
  })

  it('restores values under keys that contain dots and backslashes', () => {
    const value = { 'a.b': new Date(0), 'c\\d': { 'e.\\': 1n } }

    expect(
      inputTransformer.deserialize(JSON.parse(stringify(value)))
    ).toStrictEqual(value)
  })

  // Legacy paths read `x\\.y` as the key `x\.y`; v1 reads it as `x\` then `y`.
  it('applies paths the v1 way the guard checked, whatever meta.v says', () => {
    const output: unknown = inputTransformer.deserialize({
      json: { 'x\\': { y: '1' }, 'x\\.y': '9'.repeat(1_000_000) },
      meta: { v: 0, values: { 'x\\\\.y': ['bigint'] } },
    })

    expect(output).toStrictEqual({
      'x\\': { y: 1n },
      'x\\.y': '9'.repeat(1_000_000),
    })
  })

  it.each([0, undefined])(
    'rejects an invalid path escape when meta.v is %j',
    (v) => {
      const payload = {
        json: { 'a\\x': '1' },
        meta: { v, values: { 'a\\x': ['bigint'] } },
      }

      expect(() => {
        inputTransformer.deserialize(payload)
      }).toThrow('Input has an invalid annotation')
    }
  )

  it('counts null annotation children toward the node limit', () => {
    const keys = Array.from({ length: 10_001 }, (_, i) => `k${i}`)

    const payload = {
      json: Object.fromEntries(keys.map((key) => [key, 1])),
      meta: {
        v: 1,
        values: Object.fromEntries(keys.map((key) => [key, null])),
      },
    }

    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow('Input is too complex')
  })

  it('deserializes input that has no meta', () => {
    const output: unknown = inputTransformer.deserialize({ json: { a: 1 } })

    expect(output).toStrictEqual({ a: 1 })
  })

  it('deserializes a Date when its annotation children are null', () => {
    const output: unknown = inputTransformer.deserialize({
      json: '2020-01-01T00:00:00.000Z',
      meta: { values: ['Date', null] },
    })

    expect(output).toStrictEqual(new Date('2020-01-01T00:00:00.000Z'))
  })

  it.each([
    [
      'string children',
      {
        json: '2020-01-01T00:00:00.000Z',
        meta: { values: ['Date', 'x'] },
      },
    ],
    ['string values', { json: { a: 1 }, meta: { values: 'x' } }],
  ])('fails fast when an annotation is %s', (_label, payload) => {
    const start = performance.now()

    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow(TRPCError)
    expect(performance.now() - start).toBeLessThan(100)
  })

  it('still restores Dates, bigints, undefined, and shared values as copies', () => {
    const shared = { at: new Date(0) }

    const input = {
      map: [shared],
      n: 1n,
      nothing: undefined,
      set: shared,
    }

    // Round-trip through JSON text, as the request body does, so the shared
    // value arrives as two separate copies.
    const output: unknown = inputTransformer.deserialize(
      JSON.parse(stringify(input))
    )

    expect(output).toStrictEqual(input)

    if (!isObject(output) || !('map' in output) || !Array.isArray(output.map)) {
      throw new Error('expected deserialized object with map')
    }

    expect(output.map[0]).not.toBe('set' in output ? output.set : undefined)
  })

  it.each([
    ['far past the end', { a: [] }, `a.${2 ** 32 - 2}`],
    ['at the length', { a: ['x'] }, 'a.1'],
  ])('rejects an array index %s, before writing it', (_label, json, key) => {
    const payload = { json, meta: { v: 1, values: { [key]: ['undefined'] } } }

    const start = performance.now()

    expect(() => {
      inputTransformer.deserialize(payload)
    }).toThrow('Input has an invalid annotation')
    expect(performance.now() - start).toBeLessThan(100)
  })

  it('ignores referentialEqualities that would alias a 2^30-node DAG', () => {
    const depth = 30

    const payload = {
      json: Object.fromEntries(
        Array.from({ length: depth + 1 }, (_, i) => [i, { l: {}, r: {} }])
      ),
      meta: {
        referentialEqualities: Object.fromEntries(
          Array.from({ length: depth }, (_, i) => [i + 1, [`${i}.l`, `${i}.r`]])
        ),
      },
    }

    const expected = JSON.stringify(payload.json)
    const start = performance.now()

    const output = inputTransformer.deserialize(payload)

    expect(JSON.stringify(output)).toBe(expected)
    expect(performance.now() - start).toBeLessThan(100)
  })

  it('ignores referentialEqualities that would make the root a cycle', () => {
    const output: unknown = inputTransformer.deserialize({
      json: { self: {} },
      meta: { referentialEqualities: [['self']] },
    })

    expect(output).toStrictEqual({ self: {} })
  })
})
