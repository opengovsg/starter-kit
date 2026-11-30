import type { OxlintOverride } from 'oxlint'

import { acme } from '@acme/oxlint-config/acme.ts'
import { defineAcmeConfig } from '@acme/oxlint-config/define.ts'
import { next } from '@acme/oxlint-config/next.ts'
import {
  playwrightE2eRules,
  playwrightJsPlugins,
} from '@acme/oxlint-config/playwright.ts'
import reactQuery from '@acme/oxlint-config/react-query.ts'
import { react } from '@acme/oxlint-config/react.ts'
import sharedConfig from '@acme/oxlint-config/shared.ts'
import { storybookOverrides } from '@acme/oxlint-config/storybook.ts'
import { tailwindcssOxlint } from '@acme/oxlint-config/tailwindcss.ts'
import { vitest } from '@acme/oxlint-config/vitest.ts'

const restrictProcessEnvImport = {
  name: 'process',
  importNames: ['env'],
  message:
    "Use `import { env } from '~/env'` instead to ensure validated types.",
}

const restrictedProperties = [
  {
    object: 'process',
    property: 'env',
    message:
      "Use `import { env } from '~/env'` instead to ensure validated types.",
  },
  {
    property: 'transaction',
    allowObjects: ['db'],
    message:
      'Use db.$transaction(). The Prisma-Kysely extension does not support $kysely.transaction().',
  },
]

const routeMethods = ['route', 'routeFromHAR', 'routeWebSocket']

const routeMessage = (property: string) =>
  `Call \`page.${property}\` from helpers/network.ts. Import that stub instead of routing inline.`

// Scoped to the `page`/`context` fixtures so a plain `{ route }` field passes.
const e2eNoRoute = routeMethods.flatMap((property) =>
  ['page', 'context'].map((object) => ({
    object,
    property,
    message: routeMessage(property),
  }))
)

// Page objects reach the page as `this.page`, which an `object` match misses.
const e2eNoPoRoute = routeMethods.map((property) => ({
  property,
  message: routeMessage(property),
}))

const restrictPublicProcedure = {
  group: ['**/trpc'],
  importNames: ['publicProcedure'],
  allowTypeImports: true,
  message:
    'Use protectedProcedure. Public procedures are limited to auth and healthcheck.',
}

interface RestrictedPath {
  name: string
  importNames?: string[]
  message: string
}

interface RestrictedPattern {
  group: string[]
  importNames?: string[]
  allowTypeImports?: boolean
  message: string
}

const restrictImports = (
  patterns: RestrictedPattern[] = [],
  paths: RestrictedPath[] = []
): ['error', { paths: RestrictedPath[]; patterns: RestrictedPattern[] }] => [
  'error',
  {
    paths: [restrictProcessEnvImport, ...paths],
    patterns: [restrictPublicProcedure, ...patterns],
  },
]

const e2eRelativeImport = {
  group: ['../**'],
  message: 'Use the `~tests/e2e/...` alias; only same-folder `./` is relative.',
}

const e2eNoDb = {
  group: ['@acme/db', '@acme/db/*'],
  allowTypeImports: true,
  message:
    'Import @acme/db only from helpers/<entity>.db.ts, helpers/<entity>.factory.ts, or setup/. Add a getter on the .db.ts and assert in <entity>.expect.ts.',
}

const e2eNoSignInPO = {
  group: [
    '**/sign-in.po',
    '**/sign-in.po.ts',
    './sign-in.po',
    './sign-in.po.ts',
  ],
  message: 'Only auth/sign-in.e2e.ts covers the login UI.',
}

const e2eNoPageObject = {
  group: ['**/*.po', '**/*.po.ts', './*.po', './*.po.ts'],
  allowTypeImports: true,
  message:
    'Drive the screen through its fixture on `test` from ~tests/e2e/test. Register the page object in test.ts. sign-in.e2e.ts is the only test that imports one.',
}

// sign-in.e2e.ts may import its own page object, and no other.
const e2eOnlySignInPO = {
  ...e2eNoPageObject,
  group: [...e2eNoPageObject.group, '!./sign-in.po', '!./sign-in.po.ts'],
}

const e2eOwnTest = {
  name: '@playwright/test',
  importNames: ['test'],
  message:
    "Import `test` from '~tests/e2e/test', which adds the page-object fixtures and the end-of-test a11y scan.",
}

const config = defineAcmeConfig({
  extends: [
    sharedConfig,
    react,
    next,
    vitest,
    reactQuery,
    tailwindcssOxlint('src/app/globals.css'),
    acme,
  ],
  ignorePatterns: ['public/mockServiceWorker.js'],
  overrides: [
    {
      files: ['**/*.{js,ts,tsx}'],
      rules: {
        'react/jsx-no-constructed-context-values': 'off',
        'no-restricted-properties': ['error', ...restrictedProperties],
        'no-restricted-imports': restrictImports(),
      },
    },
    {
      files: ['src/server/api/root.ts', 'src/server/api/routers/auth/**'],
      rules: {
        'no-restricted-imports': ['error', restrictProcessEnvImport],
      },
    },
    {
      files: ['**/env.ts'],
      rules: {
        'no-restricted-properties': 'off',
        'no-restricted-imports': 'off',
      },
    },
    {
      files: [
        'src/proxy.ts',
        'src/instrumentation.ts',
        'playwright.config.ts',
        'playwright.bombadil.config.ts',
        'vitest.config.ts',
      ],
      rules: {
        'no-restricted-properties': 'off',
        'no-restricted-imports': 'off',
      },
    },
    ...storybookOverrides,
    {
      files: ['tests/bombadil/specification.ts'],
      rules: {
        // Bombadil's `State.document` is `HTMLDocument`, which this plugin
        // does not resolve the same way tsc's DOM lib does.
        'typescript/no-unsafe-argument': 'off',
        'typescript/no-unsafe-assignment': 'off',
        'typescript/no-unsafe-call': 'off',
        'typescript/no-unsafe-member-access': 'off',
        'typescript/strict-boolean-expressions': 'off',
      },
    },
    {
      files: ['tests/bombadil/**/*.e2e.ts'],
      jsPlugins: [...playwrightJsPlugins],
      rules: {
        ...playwrightE2eRules,
        'playwright/expect-expect': [
          'error',
          { assertFunctionPatterns: ['^expect'] },
        ],
        'no-restricted-properties': 'off',
      },
    },
    {
      files: ['tests/e2e/**'],
      jsPlugins: [...playwrightJsPlugins],
      rules: {
        ...playwrightE2eRules,
        // roleTag() returns `@role:${role}`; the plugin only accepts literals.
        'playwright/valid-test-tags': 'off',
        'acme/e2e-filename': 'error',
        'acme/no-e2e-storage-state': 'error',
        'acme/no-e2e-late-clock-install': 'error',
        'acme/no-e2e-literal-role-tag': 'error',
        'playwright/expect-expect': [
          'error',
          { assertFunctionPatterns: ['^expect'] },
        ],
        'no-restricted-imports': restrictImports([e2eRelativeImport, e2eNoDb]),
        'no-restricted-properties': [
          'error',
          ...restrictedProperties,
          ...e2eNoRoute,
        ],
      },
    },
    {
      files: ['tests/e2e/**/*.po.ts'],
      rules: {
        'acme/require-e2e-po-expect-scan': 'error',
        'no-restricted-properties': [
          'error',
          ...restrictedProperties,
          ...e2eNoPoRoute,
        ],
        'no-restricted-imports': restrictImports([
          e2eRelativeImport,
          e2eNoDb,
          e2eNoSignInPO,
        ]),
      },
    },
    {
      // A SignInPO fixture would hand the login UI to every test.
      files: ['tests/e2e/test.ts'],
      rules: {
        'no-restricted-imports': restrictImports([
          e2eRelativeImport,
          e2eNoDb,
          e2eNoSignInPO,
        ]),
      },
    },
    {
      files: ['tests/e2e/**/*.e2e.ts'],
      rules: {
        'no-restricted-imports': restrictImports(
          [e2eRelativeImport, e2eNoDb, e2eNoPageObject],
          [e2eOwnTest]
        ),
      },
    },
    {
      files: ['tests/e2e/auth/sign-in.e2e.ts'],
      rules: {
        'no-restricted-imports': restrictImports(
          [e2eRelativeImport, e2eNoDb, e2eOnlySignInPO],
          [e2eOwnTest]
        ),
      },
    },
    {
      files: ['tests/e2e/helpers/auth.ts'],
      rules: { 'acme/no-e2e-literal-role-tag': 'off' },
    },
    {
      files: ['tests/e2e/helpers/network.ts'],
      rules: { 'no-restricted-properties': ['error', ...restrictedProperties] },
    },
    {
      files: ['tests/e2e/helpers/*.db.ts', 'tests/e2e/helpers/*.factory.ts'],
      rules: {
        'no-restricted-imports': restrictImports(
          [e2eRelativeImport],
          [
            {
              name: '@playwright/test',
              message:
                '.db.ts and .factory.ts have no `expect`; assert in <entity>.expect.ts.',
            },
          ]
        ),
      },
    },
    {
      files: ['tests/e2e/helpers/*.db.ts'],
      rules: { 'acme/no-e2e-db-writes': 'error' },
    },
    {
      files: ['tests/e2e/setup/**'],
      rules: {
        'no-restricted-imports': restrictImports([e2eRelativeImport]),
      },
    },
    {
      files: [
        'tests/db/setup.ts',
        'tests/redis/setup.ts',
        'src/server/modules/mail/__mocks__/mail.service.ts',
      ],
      rules: {
        'anti-slop/no-module-mocking': 'off',
      },
    },
    {
      files: [
        '**/__tests__/**',
        '**/__mocks__/**',
        'tests/db/**',
        'tests/redis/**',
      ],
      rules: {
        'typescript/no-unsafe-assignment': 'off',
      },
    },
  ],
})

const dropsEnvGuard = ({ rules }: OxlintOverride) => {
  const rule = rules?.['no-restricted-imports']

  return (
    rule !== undefined &&
    rule !== 'off' &&
    !JSON.stringify(rule).includes(restrictProcessEnvImport.message)
  )
}

const droppedEnvGuard = config.overrides?.find(dropsEnvGuard)

if (droppedEnvGuard) {
  throw new Error(
    `oxlint override for ${droppedEnvGuard.files.join(', ')} sets no-restricted-imports without restrictImports(), dropping the ~/env guard.`
  )
}

export default config
