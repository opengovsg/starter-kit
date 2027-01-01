import { defineConfig } from 'oxlint'

const landminesJsPlugins = [
  { name: 'landmines', specifier: '@interfere/landmines' },
]

export const landminesTestingFiles = [
  '**/*.{test,spec,e2e}.*',
  '**/__tests__/**',
  '**/vitest.config.*',
] as const

export const landminesTestingRules = {
  'landmines/no-fixed-sleep': 'error',
  'landmines/no-flake-masking': 'error',
  'landmines/no-imported-mutation': 'error',
  'landmines/no-shared-signal': 'error',
  'landmines/no-unsignaled-poll': 'error',
  'landmines/strict-msw': 'error',
} as const

export default defineConfig({
  jsPlugins: landminesJsPlugins,
  rules: { 'landmines/no-silent-catch': 'error' },
  overrides: [
    {
      files: [...landminesTestingFiles],
      jsPlugins: landminesJsPlugins,
      rules: landminesTestingRules,
    },
  ],
})
