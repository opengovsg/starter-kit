import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { initVarlockEnv } from 'varlock/env'
import 'varlock/auto-load'

const varlockBin = path.resolve(
  import.meta.dirname,
  '../../../node_modules/.bin/varlock'
)

/**
 * Re-resolve the schema from the current process environment.
 * Varlock snapshots values at load time, so tests that stub `process.env`
 * and re-import modules have to reload before those imports.
 */
export const reloadVarlockEnv = () => {
  const stdout = execFileSync(
    varlockBin,
    ['load', '--format', 'json-full', '--compact'],
    {
      encoding: 'utf-8',
      env: process.env,
    }
  )

  const parsed: unknown = JSON.parse(stdout)
  Object.assign(globalThis, { __varlockLoadedEnv: parsed })
  process.env.__VARLOCK_ENV = stdout
  initVarlockEnv()
}
