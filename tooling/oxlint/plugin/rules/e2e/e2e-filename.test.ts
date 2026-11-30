import path from 'node:path'

import { RuleTester } from 'oxlint/plugins-dev'

import { e2eFilenameRule } from './e2e-filename.ts'

const tester = new RuleTester({
  languageOptions: { parserOptions: { lang: 'ts' } },
})

const root = '/tmp/e2e-filename-fixture/app/tests/e2e'
const code = 'export {}'

const named = (rel: string) => ({ code, filename: path.join(root, rel) })

tester.run('e2e-filename', e2eFilenameRule, {
  invalid: [
    'admin/admin.spec.ts',
    'admin/admin.test.ts',
    'admin/admin.ts',
    'helpers/user.ts',
    'helpers/user.queries.ts',
    'helpers/foo.e2e.ts',
    'setup/foo.e2e.ts',
    'setup/foo.po.ts',
    'auth/otp/sign-in.e2e.ts',
    'extra.ts',
  ].map((rel) => ({
    ...named(rel),
    errors: [{ messageId: 'suffix' }],
  })),
  valid: [
    'test.ts',
    'global-setup.ts',
    'auth.setup.ts',
    'helpers/auth.ts',
    'helpers/network.ts',
    'helpers/user.db.ts',
    'helpers/user.expect.ts',
    'helpers/verification-token.factory.ts',
    'helpers/a11y.expect.ts',
    'helpers/shared.po.ts',
    'setup/db.ts',
    'setup/session.ts',
    'public/landing.po.ts',
    'billing/invoice.e2e.ts',
    'auth/Sign-in.e2e.ts',
  ].map(named),
})
