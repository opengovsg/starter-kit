import { postgres, redis } from '@opengovsg/testcontainers'
import { createGlobalSetup } from '@opengovsg/testcontainers/vitest'

// Redis is shared across parallel workers, so start it with more logical DBs
// than any plausible worker count (default is 16); each worker selects its own
// in tests/redis/setup.ts. Postgres gets a per-file database instead.
// Same image as docker-compose.yml; the preset defaults to postgres:latest.
export default createGlobalSetup([
  postgres({
    image:
      'postgres:19@sha256:4ea94de574c17f0372722806c949757050fbb1cd7648410fe45d6bba275cc00e',
  }),
  redis({ databases: 256 }),
])
