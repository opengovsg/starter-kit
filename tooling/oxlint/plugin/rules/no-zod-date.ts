import { defineRule } from '@oxlint/plugins'
import type { ESTree } from '@oxlint/plugins'

import { getName } from '../ast.ts'

const isZod = (node: ESTree.Node) =>
  node.type === 'Identifier' && node.name === 'z'

export const noZodDateRule = defineRule({
  createOnce(context) {
    return {
      CallExpression(node) {
        const { callee } = node

        if (callee.type !== 'MemberExpression' || getName(callee) !== 'date') {
          return
        }

        const { object } = callee

        if (
          isZod(object) ||
          (object.type === 'MemberExpression' &&
            getName(object) === 'coerce' &&
            isZod(object.object))
        ) {
          context.report({ messageId: 'useDateInput', node })
        }
      },
    }
  },
  meta: {
    docs: {
      description:
        'Disallow z.date() and z.coerce.date(), which mishandle dates sent as JSON.',
    },
    messages: {
      useDateInput:
        'Use `dateInput` from ~/validators/date. Dates arrive as ISO strings: z.date() rejects them, and z.coerce.date() turns null into 1970.',
    },
    type: 'problem',
  },
})
