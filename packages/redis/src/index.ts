import Redis, { Cluster } from 'ioredis'

import { createBaseLogger } from '@acme/logging'

import type { CacheConfig } from './config'
import { resolveCacheConfig } from './config'
import { env } from './env'

const logger = createBaseLogger.system({ path: 'redis' })

declare global {
  var redis: ReturnType<typeof createRedisClient> | undefined
}

// Only reconnect when the error contains "READONLY"
// during node failover, this is thrown: 149: -READONLY You can't write against a read only replica.
const reconnectOnError = (error: Error) => error.message.includes('READONLY')
const retryStrategy = (attempt: number) => Math.min(attempt * 100, 5000)

const connect = (config: Exclude<CacheConfig, { kind: 'none' }>) => {
  if (config.kind === 'url') {
    // A rediss:// URL turns on TLS with certificate verification.
    return new Redis(config.url, { reconnectOnError, retryStrategy })
  }

  const tls = config.tls ? {} : undefined

  if (config.kind === 'cluster') {
    return new Cluster([{ host: config.host, port: config.port }], {
      clusterRetryStrategy: retryStrategy,
      // AWS cluster endpoints hand out node addresses whose TLS certificates
      // only match the DNS names, so connect by name instead of resolved IP.
      // oxlint-disable-next-line promise/prefer-await-to-callbacks -- ioredis' dnsLookup takes a Node-style callback.
      dnsLookup: (address, callback) => {
        // oxlint-disable-next-line promise/prefer-await-to-callbacks -- see above.
        callback(null, address)
      },
      redisOptions: {
        password: config.password,
        reconnectOnError,
        tls,
        username: config.username,
      },
    })
  }

  return new Redis({
    host: config.host,
    password: config.password,
    port: config.port,
    reconnectOnError,
    retryStrategy,
    tls,
    username: config.username,
  })
}

const createRedisClient = (): Redis | Cluster | null => {
  // `next build` evaluates server modules to collect page data. Build
  // environments often lack runtime config (e.g. Docker builds), so neither
  // connect nor check the TLS rule until the server starts.
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    return null
  }

  const config = resolveCacheConfig(env, process.env.NODE_ENV)

  if (config.kind === 'none') {
    logger.warn({
      message:
        'No cache configured: rate limits are kept in memory per instance. Set CACHE_URL or CACHE_HOSTNAME to share them across instances.',
    })

    return null
  }

  const client = connect(config)

  client.on('error', (err: Error) => {
    logger.error({
      error: err,
      message: 'Redis client error',
    })
  })

  return client
}

export const redis =
  globalThis.redis === undefined ? createRedisClient() : globalThis.redis

if (process.env.NODE_ENV !== 'production') {
  globalThis.redis = redis
}
