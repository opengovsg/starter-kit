import { TRPCError } from '@trpc/server'

import { createTRPCRouter, protectedProcedure } from '~/server/api/trpc'
import { getUserById } from '~/server/modules/user/user.service'

export const meRouter = createTRPCRouter({
  get: protectedProcedure.query(async ({ ctx }) => {
    const user = await getUserById(ctx.session.userId)

    // The session outlives a deleted user; the client's UNAUTHORIZED handler signs them out.
    if (user === null) {
      throw new TRPCError({ code: 'UNAUTHORIZED' })
    }

    return user
  }),
})
