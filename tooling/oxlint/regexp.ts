import { configs } from 'eslint-plugin-regexp'
import { defineConfig } from 'oxlint'

import { pluginRulesAtError } from '@acme/oxlint-config/plugin-rules.ts'

export const regexpJsPlugins = [
  { name: 'regexp', specifier: 'eslint-plugin-regexp' },
]

const regexpRecommended = pluginRulesAtError(
  'regexp/',
  configs.recommended.rules
)

if (Object.keys(regexpRecommended).length === 0) {
  throw new Error('eslint-plugin-regexp recommended produced no regexp/* rules')
}

export const regexpRules = {
  ...regexpRecommended,
  'regexp/no-control-character': 'error',
  'regexp/prefer-escape-replacement-dollar-char': 'error',
} as const

export const regexp = defineConfig({
  jsPlugins: [...regexpJsPlugins],
  rules: regexpRules,
})
