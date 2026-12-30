import { RuleTester } from 'oxlint/plugins-dev'

import { noZodDateRule } from './no-zod-date.ts'

const tester = new RuleTester({
  languageOptions: { parserOptions: { lang: 'ts' } },
})

tester.run('no-zod-date', noZodDateRule, {
  invalid: [
    'z.date()',
    'z.coerce.date()',
    "z['date']()",
    'z.object({ at: z.date().optional() })',
    'z.array(z.coerce.date().min(new Date()))',
  ].map((code) => ({ code, errors: [{ messageId: 'useDateInput' }] })),
  valid: [
    'z.iso.date()',
    'z.iso.datetime()',
    'z.coerce.number()',
    'z.object({ at: dateInput })',
    'faker.date()',
    'faker.coerce.date()',
    'date()',
  ],
})
