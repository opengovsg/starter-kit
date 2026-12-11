import { setTimeout as delay } from 'node:timers/promises'

import { db } from '@acme/db'
import { redis } from '@acme/redis'

const PROBE_MS = 1000

interface RedisProbe {
  ping: () => Promise<void>
  status: string
}

const ignoreLateRejection = () => {
  // The losing probe can reject after the race has settled.
}

// ponytail: a timed-out query keeps its pool connection until the driver aborts it
const probe = async <T>(work: Promise<T>): Promise<T> => {
  void work.catch(ignoreLateRejection)

  const timedOut = delay(PROBE_MS).then(() => {
    throw new Error('Healthcheck timed out')
  })

  void timedOut.catch(ignoreLateRejection)

  return await Promise.race([work, timedOut])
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

  try {
    await probe(client.ping())

    return 'up'
  } catch {
    return 'down'
  }
}

const databaseHealth = async (): Promise<'down' | 'up'> => {
  try {
    await probe(db.$queryRaw`SELECT 1`)

    return 'up'
  } catch {
    return 'down'
  }
}

export const healthcheck = async () => {
  let redisClient: RedisProbe | null = null

  if (redis !== null) {
    const client = redis

    redisClient = {
      ping: async () => {
        await client.ping()
      },
      status: client.status,
    }
  }

  const [database, redisStatus] = await Promise.all([
    databaseHealth(),
    redisHealth(redisClient),
  ])

  return {
    database,
    redis: redisStatus,
  }
}
