import { TRPCError } from '@trpc/server'

import { db } from '@acme/db'
import { redis } from '@acme/redis'

export const healthcheck = async () => {
  try {
    await db.$queryRaw`SELECT 1`

    // Skip when Redis is not configured. Check status first: ping() would queue
    // and hang while the client is reconnecting.
    if (redis !== null) {
      if (redis.status !== 'ready') {
        throw new Error(`Redis status: ${redis.status}`)
      }

      await redis.ping()
    }

    return {
      database: 'up',
      redis: redis === null ? 'disabled' : 'up',
    }
  } catch (error) {
    throw new TRPCError({
      cause: error,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Healthcheck failed',
    })
  }
}
