import { TRPCError } from '@trpc/server'
import { deserialize } from 'superjson'
import type { SuperJSONResult } from 'superjson'

type UntrustedAnnotation =
  | string
  | null
  | UntrustedAnnotation[]
  | { [key: string]: UntrustedAnnotation }

const isBranch = <T>(value: T): value is Extract<T, object> =>
  typeof value === 'object' && value !== null

// superjson rebuilds a Set or Map one key at a time (getNthKey), so many paths
// into that container are O(N^2). It also copies each annotation key path once
// per child, so one deep path is O(depth * children).
const MAX_ANNOTATION_DEPTH = 20
const MAX_ANNOTATION_NODES = 10_000

const annotationError = (
  values: UntrustedAnnotation | undefined
): string | undefined => {
  let nodes = 0

  const visit = (
    tree: UntrustedAnnotation | undefined,
    depth: number
  ): string | undefined => {
    if (!isBranch(tree)) {
      return undefined
    }

    nodes += 1

    if (nodes > MAX_ANNOTATION_NODES) {
      return 'Input is too complex'
    }

    const children = Array.isArray(tree) ? tree[1] : tree

    if (Array.isArray(tree) && (tree[0] === 'set' || tree[0] === 'map')) {
      return 'Input must not contain a Set or Map'
    }

    if (!isBranch(children)) {
      return undefined
    }

    for (const [key, child] of Object.entries(children)) {
      const childDepth = depth + key.split('.').length

      if (childDepth > MAX_ANNOTATION_DEPTH) {
        return 'Input is too complex'
      }

      const reason = visit(child, childDepth)

      if (reason !== undefined) {
        return reason
      }
    }

    return undefined
  }

  return visit(values, 0)
}

// superjson writes an annotation at whatever array index its path names, so
// `{ a: [] }` with the path `a.4294967294` grows `a` to 2^32 - 1 slots, which a
// parent annotation such as Date then reads one by one. Every index a real
// client annotates is already in the JSON, so a locked array turns such a
// write into a TypeError instead.
// Zod's z.array() hands procedures a fresh array, but values that pass through
// z.unknown(), z.any() or an unvalidated input stay locked: copy before push().
const lockArrays = (json: SuperJSONResult['json']) => {
  const pending = [json]

  // ponytail: no visited set, JSON.parse output is a tree and cannot cycle.
  while (pending.length > 0) {
    const value = pending.pop()

    if (isBranch(value)) {
      if (Array.isArray(value)) {
        Object.preventExtensions(value)
      }

      for (const child of Object.values(value)) {
        pending.push(child)
      }
    }
  }
}

export const deserializeInput = (input: SuperJSONResult) => {
  const reason = annotationError(input.meta?.values)

  if (reason !== undefined) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: reason,
    })
  }

  lockArrays(input.json)

  try {
    return deserialize(
      {
        json: input.json,
        // superjson applies referentialEqualities unchecked, so ~400 bytes of
        // them alias one object into a 2^30-node DAG or make the root a cycle.
        // The client serializes with dedupe off, so json already holds a full
        // copy of every shared value and dropping them only loses identity.
        meta: input.meta && { ...input.meta, referentialEqualities: undefined },
      },
      // In place, so superjson does not copy the arrays lockArrays locked.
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
