import { createTRPCRouter, publicProcedure } from '../../trpc'
import { emailAuthRouter } from './auth.email.router'

import { destroySession } from '~/server/session'
import { hashSessionId } from '~/server/session-options'

export const authRouter = createTRPCRouter({
  email: emailAuthRouter,
  logout: publicProcedure.mutation(async ({ ctx }) => {
    const { sessionId, userId } = ctx.session
    await destroySession(ctx.session)

    if (
      sessionId !== undefined &&
      sessionId !== '' &&
      userId !== undefined &&
      userId !== ''
    ) {
      ctx.logger.audit.authn.sessionTerminated({
        reason: 'logout',
        sessionId: hashSessionId(sessionId),
        userId,
      })
    }
  }),
})
