import { describe, expect, it } from 'vitest'

import { redisHealth } from '../healthcheck.service'

import { GET as live } from '~/app/api/health/route'

describe(redisHealth, () => {
  it('reports disabled when Redis is not configured', async () => {
    await expect(redisHealth(null)).resolves.toBe('disabled')
  })

  it('reports down without pinging when the client is reconnecting', async () => {
    const ping = vi.fn<() => Promise<void>>(async () => {
      await Promise.resolve()
    })

    await expect(redisHealth({ ping, status: 'reconnecting' })).resolves.toBe(
      'down'
    )
    expect(ping).not.toHaveBeenCalled()
  })

  it('reports down when a ready client ping fails', async () => {
    await expect(
      redisHealth({
        ping: async () => {
          await Promise.reject(new Error('connection reset'))
        },
        status: 'ready',
      })
    ).resolves.toBe('down')
  })

  it('reports up when a ready client answers ping', async () => {
    await expect(
      redisHealth({
        ping: async () => {
          await Promise.resolve()
        },
        status: 'ready',
      })
    ).resolves.toBe('up')
  })
})

describe('liveness', () => {
  it('returns 200 OK with no-store', async () => {
    const response = live()

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    await expect(response.text()).resolves.toBe('OK')
  })
})
