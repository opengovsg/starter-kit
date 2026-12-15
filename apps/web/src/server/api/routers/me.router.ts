import { TRPCError } from '@trpc/server'

import { createTRPCRouter, protectedProcedure } from '~/server/api/trpc'
import { getUserById } from '~/server/modules/user/user.service'

export const meRouter = createTRPCRouter({
  get: protectedProcedure.query(async ({ ctx }) => {
    const user = await getUserById(ctx.session.userId)

    // Sessions are deleted with their user, so this is only a race with that delete.
    if (user === null) {
      throw new TRPCError({ code: 'UNAUTHORIZED' })
    }

    return user
  }),
})
