import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createTestContext } from '~tests/trpc'

import { createTRPCRouter, protectedProcedure } from '../trpc'

/**
 * These tests drive tRPC's public fetch adapter, so they exercise the real
 * request parsing and response serialization path. A `createCaller` would
 * bypass serialization and prove nothing about the wire format.
 *
 * With no data transformer the wire is plain JSON: a `Date` output is an ISO
 * string, input carries no { json, meta } envelope, and `z.coerce.date()`
 * turns an ISO string input back into a `Date`.
 */
const testRouter = createTRPCRouter({
  echoDate: protectedProcedure
    .input(z.object({ at: z.coerce.date() }))
    .mutation(({ input }) => ({
      iso: input.at.toISOString(),
      isDate: input.at instanceof Date,
    })),
  epoch: protectedProcedure.query(() => ({ at: new Date(0) })),
})

const createContext = () => createTestContext({ session: { userId: 'test' } })

const call = async (path: string, init?: RequestInit) => {
  const res = await fetchRequestHandler({
    createContext,
    endpoint: '/api/trpc',
    req: new Request(`http://localhost/api/trpc/${path}`, init),
    router: testRouter,
  })

  const json: unknown = await res.json()

  return { json, status: res.status }
}

const post = async (path: string, body: { at: string }) =>
  await call(path, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })

const epochResponse = z.object({
  result: z.object({ data: z.object({ at: z.string() }) }),
})

const echoResponse = z.object({
  result: z.object({
    data: z.object({ iso: z.string(), isDate: z.boolean() }),
  }),
})

describe('tRPC wire format (no transformer)', () => {
  it('serializes a Date output as a plain ISO string, with no superjson envelope', async () => {
    const { json, status } = await call('epoch')

    expect(status).toBe(200)
    expect(epochResponse.parse(json)).toStrictEqual({
      result: { data: { at: '1970-01-01T00:00:00.000Z' } },
    })
  })

  it('coerces an ISO string input back into a Date on the server', async () => {
    const { json, status } = await post('echoDate', {
      at: '2026-11-18T03:00:00.000Z',
    })

    expect(status).toBe(200)
    expect(echoResponse.parse(json)).toStrictEqual({
      result: { data: { iso: '2026-11-18T03:00:00.000Z', isDate: true } },
    })
  })
})
