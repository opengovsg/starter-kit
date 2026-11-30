import path from 'node:path'

import { defineConfig, devices } from '@playwright/test'

process.loadEnvFile(path.resolve(import.meta.dirname, '.env.e2e'))

const isCI = Boolean(process.env.CI)
const baseUrl = process.env.PLAYWRIGHT_TEST_BASE_URL ?? 'http://localhost:3111'

export default defineConfig({
  webServer: {
    command: isCI ? 'pnpm start-e2e' : 'pnpm dev-e2e',
    reuseExistingServer: !isCI,
    url: baseUrl,
  },
  globalSetup: './tests/e2e/global-setup.ts',
  testDir: './tests/bombadil',
  testMatch: 'run.e2e.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 10 * 60 * 1000,
  forbidOnly: isCI,
  outputDir: './tests/bombadil/artifacts/playwright',
  reporter: isCI ? [['github'], ['list']] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: baseUrl,
    headless: true,
  },
})
