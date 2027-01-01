import { defineConfig } from 'oxlint'
import landmines from 'ultracite/oxlint/landmines'

import { pluginRulesAtError } from '@acme/oxlint-config/plugin-rules.ts'

const landminesJsPlugins = landmines.jsPlugins.filter(
  (plugin) => plugin.name === 'landmines'
)

if (landminesJsPlugins.length === 0) {
  throw new Error('ultracite/oxlint/landmines is missing the landmines plugin')
}

export const landminesTestingFiles = [
  '**/*.{test,spec,e2e}.*',
  '**/__tests__/**',
  '**/vitest.config.*',
] as const

const presetRules = pluginRulesAtError('landmines/', landmines.rules)

const pickRules = (names: readonly string[]) =>
  Object.fromEntries(
    names.map((name) => {
      const severity = presetRules[name]

      if (severity === undefined) {
        throw new Error(`ultracite/oxlint/landmines is missing ${name}`)
      }

      return [name, severity] as const
    })
  )

export const landminesTestingRules = pickRules([
  'landmines/no-fixed-sleep',
  'landmines/no-flake-masking',
  'landmines/no-imported-mutation',
  'landmines/no-shared-signal',
  'landmines/no-unsignaled-poll',
  'landmines/strict-msw',
])

export default defineConfig({
  jsPlugins: [...landminesJsPlugins],
  rules: pickRules(['landmines/no-silent-catch']),
  overrides: [
    {
      files: [...landminesTestingFiles],
      jsPlugins: [...landminesJsPlugins],
      rules: landminesTestingRules,
    },
  ],
})
