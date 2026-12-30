import { createEnv } from '@t3-oss/env-core'
import { z } from 'zod'

export const env = createEnv({
  emptyStringAsUndefined: true,
  runtimeEnv: process.env,
  server: {
    CACHE_HOSTNAME: z.string().trim().min(1).optional(),
    CACHE_PASSWORD: z.string().optional(),
    CACHE_PORT: z.coerce.number().default(6379),
    CACHE_USERNAME: z.string().optional(),
    CACHE_URL: z.url({ protocol: /^rediss?$/u }).optional(),
    CACHE_TLS: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    CACHE_CLUSTER: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    CACHE_ALLOW_INSECURE: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    CACHE_ALLOW_MEMORY_FALLBACK: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
  },
  skipValidation:
    (process.env.SKIP_ENV_VALIDATION ?? '') !== '' ||
    process.env.npm_lifecycle_event === 'lint',
})
