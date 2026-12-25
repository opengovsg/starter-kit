import { setTimeout as delay } from 'node:timers/promises'

import { db } from '@acme/db'
import { redis } from '@acme/redis'

const PROBE_MS = 1000

interface RedisProbe {
  ping: () => Promise<string>
  status: string
}

// ponytail: a timed-out query keeps its pool connection until the driver aborts it
const withinTimeout = async <T>(work: Promise<T>): Promise<'down' | 'up'> => {
  const controller = new AbortController()

  try {
    return await Promise.race([
      work.then(
        () => 'up' as const,
        () => 'down' as const
      ),
      delay(PROBE_MS, 'down' as const, { signal: controller.signal }).catch(
        () => 'down' as const
      ),
    ])
  } finally {
    controller.abort()
  }
}

/**
 * Redis is optional. A client that is not `ready` is `down` without calling
 * `ping()`, which would queue and hang while ioredis reconnects.
 */
export const redisHealth = async (
  client: RedisProbe | null
): Promise<'disabled' | 'down' | 'up'> => {
  if (client === null) {
    return 'disabled'
  }

  if (client.status !== 'ready') {
    return 'down'
  }

  return await withinTimeout(client.ping())
}

export const healthcheck = async () => {
  const [database, redisStatus] = await Promise.all([
    withinTimeout(db.$queryRaw`SELECT 1`),
    redisHealth(redis),
  ])

  return {
    database,
    redis: redisStatus,
  }
}
