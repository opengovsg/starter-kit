import { authRouter } from './routers/auth/auth.router'

import { meRouter } from '~/server/api/routers/me.router'
import { createTRPCRouter } from '~/server/api/trpc'

/**
 * This is the primary router for your server.
 *
 * All routers added in /api/routers should be manually added here.
 */
export const appRouter = createTRPCRouter({
  auth: authRouter,
  me: meRouter,
})

// export type definition of API
export type AppRouter = typeof appRouter
