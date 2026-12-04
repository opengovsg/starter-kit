import { TRPCError } from '@trpc/server'
import { deserialize } from 'superjson'
import type { SuperJSONResult } from 'superjson'

type UntrustedAnnotation =
  | string
  | null
  | UntrustedAnnotation[]
  | { [key: string]: UntrustedAnnotation }

const isBranch = (
  value: UntrustedAnnotation | undefined
): value is UntrustedAnnotation[] | { [key: string]: UntrustedAnnotation } =>
  typeof value === 'object' && value !== null

// superjson rebuilds a Set or Map one key at a time (getNthKey), so many paths
// into that container are O(N^2). It also copies each annotation key path once
// per child, so one deep path is O(depth * children).
// A dot inside a property name is part of that name. superjson writes it as
// `\.` and joins real fields with a bare dot. Depth counts those segments.
const MAX_ANNOTATION_DEPTH = 20
const MAX_ANNOTATION_NODES = 10_000

// Same segment count as superjson's parsePath. Not imported: that function
// is not part of superjson's public exports.
const pathSegments = (key: string, legacy: boolean): number => {
  if (!key.includes('\\')) {
    return key.split('.').length
  }

  let segments = 1

  for (let index = 0; index < key.length; index += 1) {
    const char = key[index]

    if (!legacy && char === '\\') {
      const escaped = key[index + 1]

      if (escaped === '\\') {
        index += 1
        continue
      }

      if (escaped !== '.') {
        throw new Error('invalid path')
      }
    }

    if (char === '\\' && key[index + 1] === '.') {
      index += 1
      continue
    }

    if (char === '.') {
      segments += 1
    }
  }

  return segments
}

const annotationError = (
  values: UntrustedAnnotation | undefined,
  legacy: boolean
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
      const childDepth = depth + pathSegments(key, legacy)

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

export const deserializeInput = (input: SuperJSONResult) => {
  const legacy = (input.meta?.v ?? 0) < 1
  const reason = annotationError(input.meta?.values, legacy)

  if (reason !== undefined) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: reason,
    })
  }

  return deserialize(input)
}
