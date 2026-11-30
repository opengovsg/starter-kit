import { spawnSync } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

import { expect, test } from '@playwright/test'
import { chromium } from 'playwright'

const appRoot = path.resolve(import.meta.dirname, '../..')
const artifactsDir = path.join(import.meta.dirname, 'artifacts')
const traceFile = path.join(artifactsDir, 'trace')

const bombadilTimeLimit = () => {
  const fromEnv = process.env.BOMBADIL_TIME_LIMIT

  if (fromEnv !== undefined && fromEnv !== '') {
    return fromEnv
  }

  if (process.env.CI === 'true') {
    return '5m'
  }

  return '1m'
}

const timeLimit = bombadilTimeLimit()

test('explores sign-in with Bombadil', async () => {
  await mkdir(artifactsDir, { recursive: true })

  const result = spawnSync(
    'pnpm',
    [
      'exec',
      'bombadil',
      'browser',
      'test',
      '--headless',
      '--no-sandbox',
      '--exit-on-violation',
      '--time-limit',
      timeLimit,
      '--output-path',
      traceFile,
      '--output-path-overwrite',
      'http://localhost:3111/sign-in',
      path.join(import.meta.dirname, 'specification.ts'),
    ],
    {
      cwd: appRoot,
      env: { ...process.env, CHROME: chromium.executablePath() },
      stdio: 'inherit',
    }
  )

  expect(result.status, 'Bombadil exited with a violation or error').toBe(0)
})
