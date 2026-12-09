import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createTestContext } from '~tests/trpc'

import { createTRPCContext, createTRPCRouter, publicProcedure } from '../trpc'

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
  echoDate: publicProcedure
    .input(z.object({ at: z.coerce.date() }))
    .mutation(({ input }) => ({
      iso: input.at.toISOString(),
      isDate: input.at instanceof Date,
    })),
  epoch: publicProcedure.query(() => ({ at: new Date(0) })),
})

const call = async (path: string, init?: RequestInit) => {
  const res = await fetchRequestHandler({
    createContext: () =>
      createTestContext() as unknown as Awaited<
        ReturnType<typeof createTRPCContext>
      >,
    endpoint: '/api/trpc',
    req: new Request(`http://localhost/api/trpc/${path}`, init),
    router: testRouter,
  })

  return { body: (await res.json()) as unknown, status: res.status }
}

const post = (path: string, input: unknown) =>
  call(path, {
    body: JSON.stringify(input),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })

describe('tRPC wire format (no transformer)', () => {
  it('serializes a Date output as a plain ISO string, with no superjson envelope', async () => {
    const { body, status } = await call('epoch')

    expect(status).toBe(200)
    expect(body).toStrictEqual({
      result: { data: { at: '1970-01-01T00:00:00.000Z' } },
    })
  })

  it('coerces an ISO string input back into a Date on the server', async () => {
    const { body, status } = await post('echoDate', {
      at: '2026-11-18T03:00:00.000Z',
    })

    expect(status).toBe(200)
    expect(body).toStrictEqual({
      result: { data: { iso: '2026-11-18T03:00:00.000Z', isDate: true } },
    })
  })
})
