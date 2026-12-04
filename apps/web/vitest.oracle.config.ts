import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

// require.resolve hits index.cjs, and vitest refuses that entry.

// Separate from vitest.config.ts so oracle runs do not start Postgres or Redis.
// pnpm gives @tanstack/oracles the root vitest, not this package's. Inline it
// and pin that import to the vitest running the file, or describe() has no runner.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: [
      {
        find: /^vitest$/u,
        replacement: fileURLToPath(import.meta.resolve('vitest')),
      },
    ],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.oracle.ts'],
    server: {
      deps: {
        inline: ['@tanstack/oracles'],
      },
    },
  },
})
