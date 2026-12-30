import { dehydrate, hydrate } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'

import { createQueryClient } from '../query-client'

const queryKey = ['event']
const row = { at: new Date(0), list: [new Date(1)], missing: undefined }

// What the same row looks like when httpLink fetches it.
const overHttp = {
  at: '1970-01-01T00:00:00.000Z',
  list: ['1970-01-01T00:00:00.001Z'],
}

describe('createQueryClient hydration', () => {
  it('hydrates prefetched data in the shape an HTTP fetch returns', async () => {
    const server = createQueryClient()
    await server.query({ queryFn: () => row, queryKey })

    const browser = createQueryClient()
    hydrate(browser, dehydrate(server))

    expect(browser.getQueryData(queryKey)).toStrictEqual(overHttp)
  })

  it('hydrates a query still pending at dehydration in the same shape', async () => {
    const server = createQueryClient()

    const prefetching = server.query({
      queryFn: async () => {
        await Promise.resolve()

        return row
      },
      queryKey,
    })

    const state = dehydrate(server)

    expect(state.queries[0]?.state.status).toBe('pending')

    await prefetching

    const browser = createQueryClient()
    hydrate(browser, state)

    await expect(
      browser.query({ queryFn: () => 'refetched', queryKey })
    ).resolves.toStrictEqual(overHttp)
  })

  it('keeps null, which me.get returns for a deleted user', async () => {
    const server = createQueryClient()
    await server.query({ queryFn: () => null, queryKey })

    const browser = createQueryClient()
    hydrate(browser, dehydrate(server))

    expect(browser.getQueryData(queryKey)).toBeNull()
  })
})
