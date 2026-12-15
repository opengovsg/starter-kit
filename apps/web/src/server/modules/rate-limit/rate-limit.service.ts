import { isIP } from 'node:net'

import type { RateLimiterRes } from 'rate-limiter-flexible'
import {
  BurstyRateLimiter,
  RateLimiterMemory,
  RateLimiterRedis,
} from 'rate-limiter-flexible'

import { redis } from '@acme/redis'

import type { RateLimiterConfig } from '~/server/modules/rate-limit/types'

export const RATE_LIMIT_NAMESPACE_KEY = 'rate-limit:'
export const RATE_LIMIT_BURST_NAMESPACE_KEY = 'rate-limit-burst:'

/**
 * Defaults to 2 requests per second
 * and allows bursts of up to 5 requests per 10 seconds.
 *
 * This should be enough to allow normal usage.
 * Override them in specific cases as needed, such as if rate limiting by IP address only and
 * you foresee usage in a shared network environment.
 */
const defaultConfig: Required<RateLimiterConfig> = {
  burstDuration: 10,
  burstPoints: 5,
  duration: 1,
  keyPrefix: 'app',
  points: 2,
}

// Cache for rate limiters by config
const rateLimiterCache = new Map<string, BurstyRateLimiter>()

const createRateLimiter = (config: RateLimiterConfig): BurstyRateLimiter => {
  const mergedConfig = { ...defaultConfig, ...config }
  const cacheKey = JSON.stringify(mergedConfig)

  const cached = rateLimiterCache.get(cacheKey)

  if (cached) {
    return cached
  }

  // In-memory fallback limiter
  const memoryLimiter = new RateLimiterMemory({
    duration: mergedConfig.duration,
    points: mergedConfig.points,
  })

  // If no Redis, use memory-only limiter
  if (!redis) {
    const memoryBurstLimiter = new RateLimiterMemory({
      duration: mergedConfig.burstDuration,
      points: mergedConfig.burstPoints,
    })

    const limiter = new BurstyRateLimiter(memoryLimiter, memoryBurstLimiter)
    rateLimiterCache.set(cacheKey, limiter)

    return limiter
  }

  const limiter = new BurstyRateLimiter(
    new RateLimiterRedis({
      duration: mergedConfig.duration,
      insuranceLimiter: memoryLimiter,
      keyPrefix: `${RATE_LIMIT_NAMESPACE_KEY}${mergedConfig.keyPrefix}:`,
      points: mergedConfig.points,
      rejectIfRedisNotReady: true,
      storeClient: redis,
    }),
    new RateLimiterRedis({
      duration: mergedConfig.burstDuration,
      insuranceLimiter: new RateLimiterMemory({
        duration: mergedConfig.burstDuration,
        points: mergedConfig.burstPoints,
      }),
      keyPrefix: `${RATE_LIMIT_BURST_NAMESPACE_KEY}${mergedConfig.keyPrefix}:`,
      points: mergedConfig.burstPoints,
      rejectIfRedisNotReady: true,
      storeClient: redis,
    })
  )

  rateLimiterCache.set(cacheKey, limiter)

  return limiter
}

/**
 * Rate limit check function for use in tRPC middlewares
 *
 * @example
 * // In a tRPC middleware:
 * await checkRateLimit({
 *   key: getRateLimitKey(ctx),
 *   options: { points: 10, duration: 60 }
 * })
 */
export const checkRateLimit = async ({
  key,
  options = {},
  pointsToConsume = 1,
}: {
  key: string
  options?: RateLimiterConfig
  pointsToConsume?: number
}): Promise<RateLimiterRes> => {
  const limiter = createRateLimiter(options)

  return await limiter.consume(key, pointsToConsume)
}

/**
 * One host with a routed IPv6 /64 controls 2^64 addresses, so key IPv6
 * clients by their /64 network. IPv4 and IPv4-mapped addresses stay whole.
 */
const toRateLimitAddress = (ipAddress: string): string => {
  if (isIP(ipAddress) !== 6) {
    return ipAddress
  }

  // The URL parser gives the canonical compressed form, e.g. "2001:db8::1".
  const canonical = new URL(`http://[${ipAddress}]`).hostname.slice(1, -1)

  if (canonical.startsWith('::ffff:')) {
    return canonical
  }

  const [head = '', tail = ''] = canonical.split('::')
  const headGroups = head === '' ? [] : head.split(':')
  const tailGroups = tail === '' ? [] : tail.split(':')

  const zeroGroups = Array.from<string>({
    length: 8 - headGroups.length - tailGroups.length,
  }).fill('0')

  return `${[...headGroups, ...zeroGroups, ...tailGroups].slice(0, 4).join(':')}::/64`
}

export const createRateLimitFingerprint = ({
  userId,
  ipAddress,
  path,
}: {
  userId: string | undefined
  ipAddress: string | null
  path: string
}) => {
  if (userId !== undefined && userId !== '') {
    return `userId:${userId}:${path}`
  }

  // Replace colons so Redis keys stay compatible with the common
  // "namespace:subkey" convention and any tooling that treats ":" as a key separator.
  // ipAddress is a validated IP or null, so no client can send "unknown".
  const address = ipAddress === null ? 'unknown' : toRateLimitAddress(ipAddress)

  return `ip:${address.replaceAll(':', '_')}:${path}`
}
