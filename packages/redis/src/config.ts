export interface CacheEnv {
  /** One `rediss://` connection string, e.g. Upstash's TCP URL. Wins over CACHE_HOSTNAME. */
  CACHE_URL?: string
  CACHE_HOSTNAME?: string
  CACHE_PORT?: number
  CACHE_USERNAME?: string
  CACHE_PASSWORD?: string
  /** Defaults to true in production. */
  CACHE_TLS?: boolean
  /** Cluster-mode endpoints: MemoryDB, ElastiCache Serverless, cluster-mode ElastiCache. */
  CACHE_CLUSTER?: boolean
  /** Production only: allow a plaintext connection. */
  CACHE_ALLOW_INSECURE?: boolean
}

interface NodeConfig {
  host: string
  password: string | undefined
  port: number | undefined
  tls: boolean
  username: string | undefined
}

export type CacheConfig =
  | { kind: 'none' }
  | { kind: 'url'; url: string }
  | ({ kind: 'cluster' } & NodeConfig)
  | ({ kind: 'standalone' } & NodeConfig)

/**
 * Decide how to reach the cache, if one is configured.
 *
 * The cache is optional: without one, rate limits are kept in memory per
 * instance. When one is configured in production, its password and limiter
 * keys must not cross the network in cleartext unless explicitly allowed.
 */
export const resolveCacheConfig = (
  env: CacheEnv,
  nodeEnv: string | undefined
): CacheConfig => {
  const isProduction = nodeEnv === 'production'

  const assertTls = (tls: boolean) => {
    if (isProduction && !tls && env.CACHE_ALLOW_INSECURE !== true) {
      throw new Error(
        'The cache connection must use TLS in production (a rediss:// CACHE_URL, or CACHE_TLS not false). Set CACHE_ALLOW_INSECURE=true to accept a plaintext connection.'
      )
    }
  }

  if (env.CACHE_URL !== undefined && env.CACHE_URL !== '') {
    if (env.CACHE_CLUSTER === true) {
      throw new Error(
        'CACHE_CLUSTER needs CACHE_HOSTNAME; CACHE_URL is for single-endpoint caches such as Upstash.'
      )
    }

    assertTls(env.CACHE_URL.startsWith('rediss://'))

    return { kind: 'url', url: env.CACHE_URL }
  }

  if (env.CACHE_HOSTNAME === undefined || env.CACHE_HOSTNAME === '') {
    return { kind: 'none' }
  }

  const tls = env.CACHE_TLS ?? isProduction

  assertTls(tls)

  return {
    host: env.CACHE_HOSTNAME,
    kind: env.CACHE_CLUSTER === true ? 'cluster' : 'standalone',
    password: env.CACHE_PASSWORD,
    port: env.CACHE_PORT,
    tls,
    username: env.CACHE_USERNAME,
  }
}
