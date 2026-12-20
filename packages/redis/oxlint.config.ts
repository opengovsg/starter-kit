import base from '@acme/oxlint-config'

import { defineAcmeConfig } from '@acme/oxlint-config/define.ts'

export default defineAcmeConfig({
  extends: [base],
  ignorePatterns: ['src/varlock-env.ts'],
})
