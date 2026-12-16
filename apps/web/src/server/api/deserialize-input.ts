import { TRPCError } from '@trpc/server'
import { deserialize } from 'superjson'
import type { SuperJSONResult } from 'superjson'

type JsonValue = SuperJSONResult['json']

type JsonContainer = Extract<JsonValue, object>

// What a request may put in meta.values, before annotationError checks it.
type UntrustedAnnotation =
  | string
  | number
  | boolean
  | null
  | UntrustedAnnotation[]
  | { [key: string]: UntrustedAnnotation }

const isBranch = <T>(value: T): value is Extract<T, object> =>
  typeof value === 'object' && value !== null

// Bounds the segments each annotation takes to resolve.
const MAX_ANNOTATION_DEPTH = 20
const MAX_ANNOTATION_NODES = 10_000

// BigInt() parses in superlinear time (~90ms for 1.8M digits), so every string
// a transform parses is capped. Real values are a few dozen characters.
const MAX_SCALAR_LENGTH = 1000

const TYPED_ARRAYS = new Set<UntrustedAnnotation | undefined>([
  'Int8Array',
  'Uint8Array',
  'Uint8ClampedArray',
  'Int16Array',
  'Uint16Array',
  'Int32Array',
  'Uint32Array',
  'Float32Array',
  'Float64Array',
  'BigInt64Array',
  'BigUint64Array',
])

const UNSUPPORTED_TYPE = 'Input contains an unsupported type'
const INVALID_ANNOTATION = 'Input has an invalid annotation'
const TOO_COMPLEX = 'Input is too complex'

const isShortString = <T>(value: T): value is Extract<T, string> =>
  typeof value === 'string' && value.length <= MAX_SCALAR_LENGTH

// Only the types a client's superjson.serialize emits for plain inputs. The
// rest are refused: Set and Map rebuild in O(N^2), URL and regexp parse
// arbitrarily large strings, and class, custom and symbol are not registered.
// Each allowed transform costs at most linear time in the JSON value it reads.
const valueError = (
  type: UntrustedAnnotation | undefined,
  value: JsonValue
): string | undefined => {
  if (type === 'undefined') {
    return undefined
  }

  if (type === 'number' || type === 'bigint' || type === 'Date') {
    return isShortString(value) ? undefined : INVALID_ANNOTATION
  }

  if (
    Array.isArray(type) &&
    type.length === 2 &&
    type[0] === 'typed-array' &&
    TYPED_ARRAYS.has(type[1])
  ) {
    return Array.isArray(value) &&
      value.every((item) => Number.isFinite(item) || isShortString(item))
      ? undefined
      : INVALID_ANNOTATION
  }

  return UNSUPPORTED_TYPE
}

// superjson's parsePath for meta.v >= 1, which deserializeInput forces.
const parseKey = (key: string): string[] | undefined => {
  const segments = []
  let segment = ''

  for (let i = 0; i < key.length; i += 1) {
    const char = key.charAt(i)

    if (char === '.') {
      segments.push(segment)
      segment = ''
    } else if (char === '\\') {
      const escaped = key.charAt(i + 1)

      if (escaped !== '\\' && escaped !== '.') {
        return undefined
      }

      segment += escaped
      i += 1
    } else {
      segment += char
    }
  }

  segments.push(segment)

  return segments
}

// superjson reads an array index as +key, so `0`, `00` and `0x0` all name the
// first element.
const CANONICAL_INDEX = /^(?:0|[1-9]\d*)$/u

interface Location {
  parent: JsonContainer | undefined
  key: string
  value: JsonValue
}

// The JSON location one path segment names below `value`, if it exists.
const childAt = (value: JsonValue, key: string): Location | undefined => {
  if (Array.isArray(value)) {
    return CANONICAL_INDEX.test(key) && Number(key) < value.length
      ? { parent: value, key, value: value[Number(key)] }
      : undefined
  }

  return isBranch(value) && Object.hasOwn(value, key)
    ? { parent: value, key, value: value[key] }
    : undefined
}

// Resolves every annotation against the JSON it will transform, so that each
// leaf names an existing value and no two leaves name the same one. Without
// that, `a.0`, `a.00`, `a.000`... or the same path split across tree levels
// make superjson run one transform per leaf on one large value.
const annotationError = (
  values: UntrustedAnnotation | undefined,
  json: JsonValue
): string | undefined => {
  let nodes = 0
  // JSON.parse output is a tree, so a container and a key name one location.
  const annotated = new Map<JsonContainer | undefined, Set<string>>()

  const visit = (
    tree: UntrustedAnnotation | undefined,
    { parent, key, value }: Location,
    depth: number
  ): string | undefined => {
    // Counted before the null check, as superjson still parses the key of a
    // null child.
    nodes += 1

    if (nodes > MAX_ANNOTATION_NODES) {
      return TOO_COMPLEX
    }

    if (tree === null || tree === undefined) {
      return undefined
    }

    if (!isBranch(tree)) {
      return INVALID_ANNOTATION
    }

    // A leaf: [type] or [type, children]. No allowed type has children.
    if (Array.isArray(tree)) {
      if (tree.length > 2 || (tree[1] !== undefined && tree[1] !== null)) {
        return INVALID_ANNOTATION
      }

      const keys = annotated.get(parent) ?? new Set()

      if (keys.has(key)) {
        return INVALID_ANNOTATION
      }

      annotated.set(parent, keys.add(key))

      return valueError(tree[0], value)
    }

    for (const [childKey, child] of Object.entries(tree)) {
      const segments = parseKey(childKey)

      if (segments === undefined) {
        return INVALID_ANNOTATION
      }

      const childDepth = depth + segments.length

      if (childDepth > MAX_ANNOTATION_DEPTH) {
        return TOO_COMPLEX
      }

      let location: Location | undefined = { parent, key, value }

      for (const segment of segments) {
        location = childAt(location.value, segment)

        if (location === undefined) {
          return INVALID_ANNOTATION
        }
      }

      const reason = visit(child, location, childDepth)

      if (reason !== undefined) {
        return reason
      }
    }

    return undefined
  }

  return visit(values, { parent: undefined, key: '', value: json }, 0)
}

// tRPC passes whatever JSON.parse returned, so the envelope can be any JSON
// value. A client always sends an object.
export const deserializeInput = (input: SuperJSONResult | null | undefined) => {
  if (!isBranch(input) || Array.isArray(input)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid input' })
  }

  // meta.values on an array is the inherited Array.prototype.values, so only
  // a non-array object meta is read.
  const values =
    isBranch(input.meta) && !Array.isArray(input.meta)
      ? input.meta.values
      : undefined

  const reason = annotationError(values, input.json)

  if (reason !== undefined) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: reason,
    })
  }

  try {
    return deserialize(
      {
        json: input.json,
        // Built field by field: spreading an untrusted meta copies every
        // index of a 2 MB string or array.
        // referentialEqualities are left out because superjson applies them
        // unchecked, so ~400 bytes of them alias one object into a 2^30-node
        // DAG or make the root a cycle. The client serializes with dedupe off,
        // so json already holds a full copy of every shared value and dropping
        // them only loses identity.
        // v is 1 because the paths were parsed the v1 way above, which every
        // client sends.
        meta: { v: 1, values },
      },
      // The request body is parsed fresh for this call, so no copy is needed.
      { inPlace: true }
    )
  } catch (error) {
    throw new TRPCError({
      cause: error,
      code: 'BAD_REQUEST',
      message: 'Invalid input',
    })
  }
}
