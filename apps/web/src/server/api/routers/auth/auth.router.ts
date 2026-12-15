import { createTRPCRouter, publicProcedure } from '../../trpc'
import { emailAuthRouter } from './auth.email.router'

export const authRouter = createTRPCRouter({
  email: emailAuthRouter,
  logout: publicProcedure.mutation(async ({ ctx }) => {
    const { sessionId, userId } = ctx.session
    await ctx.session.destroy()

    if (
      sessionId !== undefined &&
      sessionId !== '' &&
      userId !== undefined &&
      userId !== ''
    ) {
      ctx.logger.audit.authn.sessionTerminated({
        reason: 'logout',
        sessionId,
        userId,
      })
    }
  }),
})
