import { describe, expect, it } from 'vitest'

import { resolveCacheConfig } from '@acme/redis/config'

const aws = {
  CACHE_HOSTNAME: 'clustercfg.example.cache.amazonaws.com',
  CACHE_PORT: 6379,
}

const upstash = 'rediss://default:token@example.upstash.io:6379'

describe(resolveCacheConfig, () => {
  describe('in production', () => {
    it('refuses to run without a cache unless memory fallback is allowed', () => {
      expect(() => resolveCacheConfig({}, 'production')).toThrow(
        'No cache configured'
      )
      expect(
        resolveCacheConfig({ CACHE_ALLOW_MEMORY_FALLBACK: true }, 'production')
      ).toStrictEqual({ kind: 'none' })
    })

    it('uses TLS for a hostname by default', () => {
      expect(resolveCacheConfig(aws, 'production')).toMatchObject({
        kind: 'standalone',
        tls: true,
      })
    })

    it('connects to cluster-mode endpoints with the cluster client', () => {
      expect(
        resolveCacheConfig({ ...aws, CACHE_CLUSTER: true }, 'production')
      ).toMatchObject({ kind: 'cluster', tls: true })
    })

    it('refuses plaintext unless explicitly allowed', () => {
      expect(() =>
        resolveCacheConfig({ ...aws, CACHE_TLS: false }, 'production')
      ).toThrow('must use TLS')
      expect(() =>
        resolveCacheConfig({ CACHE_URL: 'redis://example:6379' }, 'production')
      ).toThrow('must use TLS')
      expect(
        resolveCacheConfig(
          { ...aws, CACHE_ALLOW_INSECURE: true, CACHE_TLS: false },
          'production'
        )
      ).toMatchObject({ tls: false })
    })

    it('accepts an Upstash rediss:// URL', () => {
      expect(
        resolveCacheConfig({ CACHE_URL: upstash }, 'production')
      ).toStrictEqual({
        kind: 'url',
        url: upstash,
      })
    })

    it('prefers CACHE_URL over CACHE_HOSTNAME', () => {
      expect(
        resolveCacheConfig({ ...aws, CACHE_URL: upstash }, 'production')
      ).toMatchObject({ kind: 'url' })
    })

    it('rejects CACHE_CLUSTER with CACHE_URL', () => {
      expect(() =>
        resolveCacheConfig(
          { CACHE_CLUSTER: true, CACHE_URL: upstash },
          'production'
        )
      ).toThrow('CACHE_CLUSTER needs CACHE_HOSTNAME')
    })
  })

  describe('outside production', () => {
    it.each(['development', 'test', undefined])(
      'allows no cache and plaintext local Redis (%s)',
      (nodeEnv) => {
        expect(resolveCacheConfig({}, nodeEnv)).toStrictEqual({ kind: 'none' })
        expect(
          resolveCacheConfig(
            { CACHE_HOSTNAME: 'localhost', CACHE_PORT: 63_791 },
            nodeEnv
          )
        ).toMatchObject({ kind: 'standalone', tls: false })
      }
    )
  })
})
