/*
This oracle owns deserializeInput's promise for tRPC input. A superjson
payload comes back as the value superjson would restore, unless it carries
a Set or Map or its annotation path is deeper than 20 segments, in which
case the call throws BAD_REQUEST. The checkpoint is that return or that
message. It owns src/server/api/deserialize-input.ts#deserializeInput.
tRPC assigns that function to every procedure's input transformer.

```ts
deserializeInput(serialize({ 'p.p.p.p.p.p.p.p.p.p.p.p.p.p.p.p.p.p.p.p.p': date }))
// → the object, with that Date restored
deserializeInput(serialize(new Set([1])))
// → BAD_REQUEST "Input must not contain a Set or Map"
deserializeInput(serialize(nestedDate(21)))
// → BAD_REQUEST "Input is too complex"
```

A name with twenty dots is one property. Counting every dot treats it as
twenty-one segments, so a Date under that name is rejected. Nineteen dots
under the same rule is restored.

superjson writes a dot inside a name as `\.` and joins real fields with a
bare dot. The depth cap counts those segments, because each segment is one
step of the path it copies. A Set or Map tag is rejected before that walk.

For every payload with no Set or Map and at most 20 parsed segments,
deserializeInput returns the value superjson deserializes. Decision by
Adrian Goh (GitHub adriangohjw), 2026-12-04: a dot inside a property name
is part of the name, not a segment. The file comment says one deep path is
O(depth * children). A caller otherwise sees "Input is too complex" for a
Date under a dotted name.

For every payload whose annotations include a Set or a Map, the call throws
BAD_REQUEST "Input must not contain a Set or Map". Commit 03ec2f0: no
procedure accepts those collections.

For every other payload whose parsed path is longer than 20 segments, the
call throws BAD_REQUEST "Input is too complex". That is MAX_ANNOTATION_DEPTH.

The success model restores the value with superjson, not with the guard.
Histories are values run through serialize: dotted names, a nest of 20, a
nest of 21, a Set, and a Map. The driver records the packed return or the
thrown message and code. The check compares that record with the model.

The 10_000-node cap is not generated here; trpc.test.ts already rejects
10_001 undefined fields. Shared reference identity is not compared. URL,
RegExp, and Error leaves are not generated. A Set sitting past the depth
cap is not generated: the walk returns whichever reason it hits first, and
that order is not its own promise.
*/

import { differs, oracleProperty, pass } from '@tanstack/oracles'
import { TRPCError } from '@trpc/server'
import {
  boolean as fcBoolean,
  constantFrom,
  integer,
  record,
  string as fcString,
} from 'fast-check'
import { deserialize, serialize } from 'superjson'

import { deserializeInput } from './deserialize-input'

const DEPTH_CAP = 20
const SET_MESSAGE = 'Input must not contain a Set or Map'
const COMPLEX_MESSAGE = 'Input is too complex'

type Leaf = 'date' | 'bigint' | 'undef' | 'nan' | 'neg0' | 'str' | 'num'

interface FieldHistory {
  key: string
  wrappers: number
  leaf: Leaf
}

interface CollectionHistory {
  collection: 'set' | 'map'
  wrap: boolean
  empty: boolean
}

interface DepthHistory {
  segments: number
}

interface PackedDate {
  kind: 'date'
  time: number
}

interface PackedRecord {
  [key: string]: Packed
}

type Packed =
  | string
  | number
  | bigint
  | PackedDate
  | Packed[]
  | PackedRecord
  | undefined

interface RestoredRecord {
  [key: string]: Restored
}

type Restored =
  | string
  | number
  | bigint
  | Date
  | Restored[]
  | RestoredRecord
  | Set<number>
  | Map<string, number>
  | undefined

interface Outcome {
  thrown: boolean
  message: string | null
  code: string | null
  value: Packed | null
}

const dots = (count: number) =>
  Array.from({ length: count + 1 })
    .fill('p')
    .join('.')

const leafValue = (leaf: Leaf): Restored => {
  switch (leaf) {
    case 'date': {
      return new Date(0)
    }

    case 'bigint': {
      return 1n
    }

    case 'undef': {
      return undefined
    }

    case 'nan': {
      return Number.NaN
    }

    case 'neg0': {
      return -0
    }

    case 'str': {
      return 'text'
    }

    case 'num': {
      return 1
    }

    default: {
      throw new Error('leaf outside the grammar')
    }
  }
}

const fieldValue = (history: FieldHistory): Restored => {
  let node: Restored = { [history.key]: leafValue(history.leaf) }

  for (let index = 0; index < history.wrappers; index += 1) {
    node = { k: node }
  }

  return node
}

const collectionValue = (history: CollectionHistory): Restored => {
  const value =
    history.collection === 'set'
      ? new Set(history.empty ? [] : [1])
      : new Map(history.empty ? [] : [['a', 1]])

  return history.wrap ? { held: value } : value
}

const depthValue = (history: DepthHistory): Restored => {
  let node: Restored = new Date(0)

  for (let index = 0; index < history.segments; index += 1) {
    node = { k: node }
  }

  return node
}

const isRestoredRecord = (value: Restored): value is RestoredRecord => {
  if (!(value instanceof Object)) {
    return false
  }

  if (Array.isArray(value) || value instanceof Date) {
    return false
  }

  if (value instanceof Set || value instanceof Map) {
    return false
  }

  return !('kind' in value)
}

const isPackedRecord = (value: Packed): value is PackedRecord => {
  if (!(value instanceof Object) || Array.isArray(value)) {
    return false
  }

  return !('kind' in value)
}

const pack = (value: Restored): Packed => {
  if (!(value instanceof Object)) {
    return value
  }

  if (value instanceof Date) {
    return { kind: 'date', time: value.getTime() }
  }

  if (Array.isArray(value)) {
    return value.map((item) => pack(item))
  }

  if (
    value instanceof Set ||
    value instanceof Map ||
    !isRestoredRecord(value)
  ) {
    return undefined
  }

  const packed: PackedRecord = {}

  for (const key of Object.keys(value)) {
    packed[key] = pack(value[key])
  }

  return packed
}

const thrown = (error: Error): Outcome => ({
  thrown: true,
  message: error.message,
  code: error instanceof TRPCError ? error.code : null,
  value: null,
})

const returned = (value: Restored): Outcome => ({
  thrown: false,
  message: null,
  code: null,
  value: pack(value),
})

const isRestored = (value: unknown): value is Restored => {
  if (value === undefined || value instanceof Date) {
    return true
  }

  if (value instanceof Set || value instanceof Map) {
    return true
  }

  if (Array.isArray(value)) {
    return value.every((item) => isRestored(item))
  }

  if (value === null) {
    return false
  }

  if (Object(value) !== value) {
    return true
  }

  if (!(value instanceof Object)) {
    return false
  }

  return Object.entries(value).every((entry) => isRestored(entry[1]))
}

const runInput = (value: Restored): Outcome => {
  try {
    const output = deserializeInput(serialize(value))

    if (!isRestored(output)) {
      return {
        thrown: true,
        message: 'deserialize failed',
        code: null,
        value: null,
      }
    }

    return returned(output)
  } catch (error) {
    if (error instanceof Error) {
      return thrown(error)
    }

    return {
      thrown: true,
      message: 'deserialize failed',
      code: null,
      value: null,
    }
  }
}

const reject = (message: string): Outcome => ({
  thrown: true,
  message,
  code: 'BAD_REQUEST',
  value: null,
})

const keyArbitrary = fcString({
  unit: constantFrom('p', 'q', '.', '\\', 'a', '0'),
  minLength: 0,
  maxLength: 41,
})

const fieldArbitrary = record({
  key: keyArbitrary,
  wrappers: integer({ min: 0, max: DEPTH_CAP - 1 }),
  leaf: constantFrom<Leaf>(
    'date',
    'bigint',
    'undef',
    'nan',
    'neg0',
    'str',
    'num'
  ),
})

const isOutcome = (value: unknown): value is Outcome => {
  if (!(value instanceof Object)) {
    return false
  }

  return 'thrown' in value && 'value' in value
}

const isPackedDate = (value: Packed): value is PackedDate => {
  if (!(value instanceof Object) || Array.isArray(value)) {
    return false
  }

  return 'kind' in value
}

const shiftDate = (outcome: Outcome): Outcome => {
  if (
    outcome.thrown ||
    outcome.value === null ||
    !isPackedRecord(outcome.value)
  ) {
    return outcome
  }

  const [first] = Object.entries(outcome.value)

  if (first === undefined) {
    return outcome
  }

  const [key, leaf] = first

  if (!isPackedDate(leaf)) {
    return outcome
  }

  return {
    ...outcome,
    value: { [key]: { kind: 'date', time: leaf.time + 1 } },
  }
}

const resultOf = (
  observations: readonly { checkpoint: string; value: unknown }[]
): Outcome | undefined => {
  const found = observations.find((item) => item.checkpoint === 'result')

  if (found === undefined || !isOutcome(found.value)) {
    return undefined
  }

  return found.value
}

oracleProperty<FieldHistory, Outcome>({
  id: 'within-caps',
  owns: ['src/server/api/deserialize-input.ts#deserializeInput'],
  law: {
    statement:
      'For every superjson payload with no Set or Map and at most 20 parsed path segments, deserializeInput returns the value superjson deserializes.',
    authority:
      'Decision by Adrian Goh (GitHub adriangohjw), 2026-12-04: a dot inside a property name is part of the name, not a segment. deserialize-input.ts: one deep path is O(depth * children).',
    limits:
      'Histories stay at or under 20 segments and do not build 10_000 annotation nodes, shared references, URL, RegExp, or Error leaves.',
  },
  histories: {
    arbitrary: fieldArbitrary,
    runs: 80,
    fixedSeeds: [1],
    bases: 1,
    drawnBases: 0,
    states: ['dotted-name', 'depth-cap'],
    constructed: [
      {
        name: 'twenty dots',
        enters: ['dotted-name'],
        build: (): FieldHistory => ({
          key: dots(20),
          wrappers: 0,
          leaf: 'date',
        }),
      },
      {
        name: 'nineteen dots under one field',
        enters: ['dotted-name'],
        build: (): FieldHistory => ({
          key: dots(19),
          wrappers: 1,
          leaf: 'date',
        }),
      },
      {
        name: 'twenty real segments',
        enters: ['depth-cap'],
        build: (): FieldHistory => ({
          key: 'p',
          wrappers: DEPTH_CAP - 1,
          leaf: 'date',
        }),
      },
    ],
  },
  model: (history) =>
    returned(deserialize<Restored>(serialize(fieldValue(history)))),
  driver: (history, observe) => {
    if (history.key.includes('.')) {
      observe('reach', 'dotted-name')
    }

    if (history.wrappers === DEPTH_CAP - 1) {
      observe('reach', 'depth-cap')
    }

    observe('result', runInput(fieldValue(history)))
  },
  check: (_history, observations, expected) => {
    const actual = resultOf(observations)

    return differs('result', 'within caps', actual, expected) ?? pass
  },
  // The no-backslash path uses split, which matches the walker and does less.
  work: { ratio: 1 },
  calibrations: [
    {
      name: 'shifted date',
      law: 'within caps',
      history: { constructed: 'twenty dots' },
      corrupt: (trace) =>
        trace.map((observation) => {
          if (
            observation.checkpoint !== 'result' ||
            !isOutcome(observation.value)
          ) {
            return observation
          }

          return { ...observation, value: shiftDate(observation.value) }
        }),
    },
  ],
})

oracleProperty<CollectionHistory, Outcome>({
  id: 'no-set-or-map',
  owns: ['src/server/api/deserialize-input.ts#deserializeInput'],
  law: {
    statement:
      'For every payload whose annotations include a Set or a Map, deserializeInput throws BAD_REQUEST "Input must not contain a Set or Map".',
    authority:
      'Commit 03ec2f0: a crafted Set or Map walks getNthKey in O(N^2) before auth or zod, and no procedure accepts those collections.',
    limits:
      'Histories are one Set or Map, empty or holding one value, at the root or under one field.',
  },
  histories: {
    arbitrary: record({
      collection: constantFrom<'set' | 'map'>('set', 'map'),
      wrap: fcBoolean(),
      empty: fcBoolean(),
    }),
    runs: 20,
    fixedSeeds: [1],
    bases: 1,
    drawnBases: 0,
    states: ['collection'],
    constructed: [
      {
        name: 'empty set',
        enters: ['collection'],
        build: (): CollectionHistory => ({
          collection: 'set',
          wrap: false,
          empty: true,
        }),
      },
    ],
  },
  model: () => reject(SET_MESSAGE),
  driver: (history, observe) => {
    observe('reach', 'collection')
    observe('result', runInput(collectionValue(history)))
  },
  check: (_history, observations, expected) => {
    const actual = resultOf(observations)

    return differs('result', 'no set or map', actual, expected) ?? pass
  },
  calibrations: [
    {
      name: 'set accepted',
      law: 'no set or map',
      history: { constructed: 'empty set' },
      corrupt: (trace) =>
        trace.map((observation) => {
          if (observation.checkpoint !== 'result') {
            return observation
          }

          return {
            ...observation,
            value: {
              thrown: false,
              message: null,
              code: null,
              value: null,
            },
          }
        }),
    },
  ],
})

oracleProperty<DepthHistory, Outcome>({
  id: 'too-complex',
  owns: ['src/server/api/deserialize-input.ts#deserializeInput'],
  law: {
    statement:
      'For every payload whose parsed annotation path is longer than 20 segments and that has no Set or Map, deserializeInput throws BAD_REQUEST "Input is too complex".',
    authority:
      'deserialize-input.ts MAX_ANNOTATION_DEPTH is 20. Commit da42f90: a deep meta.values path with many children is O(depth * children).',
    limits:
      'Histories are a Date under 21 to 24 single-letter fields. The node cap is not in this grammar.',
  },
  histories: {
    arbitrary: record({
      segments: integer({ min: DEPTH_CAP + 1, max: DEPTH_CAP + 4 }),
    }),
    runs: 10,
    fixedSeeds: [1],
    bases: 1,
    drawnBases: 0,
    states: ['over-depth'],
    constructed: [
      {
        name: 'twenty-one segments',
        enters: ['over-depth'],
        build: (): DepthHistory => ({ segments: DEPTH_CAP + 1 }),
      },
    ],
  },
  model: () => reject(COMPLEX_MESSAGE),
  driver: (history, observe) => {
    observe('reach', 'over-depth')
    observe('result', runInput(depthValue(history)))
  },
  check: (_history, observations, expected) => {
    const actual = resultOf(observations)

    return differs('result', 'too complex', actual, expected) ?? pass
  },
  calibrations: [
    {
      name: 'deep path accepted',
      law: 'too complex',
      history: { constructed: 'twenty-one segments' },
      corrupt: (trace) =>
        trace.map((observation) => {
          if (observation.checkpoint !== 'result') {
            return observation
          }

          return {
            ...observation,
            value: {
              thrown: false,
              message: null,
              code: null,
              value: null,
            },
          }
        }),
    },
  ],
})
