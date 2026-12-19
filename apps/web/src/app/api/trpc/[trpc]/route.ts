import type { NextRequest } from 'next/server'

import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { z } from 'zod'

import { APP_VERSION_HEADER_KEY } from '~/constants'
import { env } from '~/env'
import { appRouter } from '~/server/api/root'
import { createTRPCContext } from '~/server/api/trpc'
import { summarizeZodError } from '~/server/utils/zod-error'

/**
 * Configure basic CORS headers
 * You should extend this to match your needs
 */
const setCorsHeaders = (res: Response) => {
  res.headers.set('Access-Control-Allow-Origin', '*')
  res.headers.set('Access-Control-Request-Method', '*')
  res.headers.set('Access-Control-Allow-Methods', 'OPTIONS, GET, POST')
  res.headers.set('Access-Control-Allow-Headers', '*')
}

export const OPTIONS = () => {
  const response = new Response(null, {
    status: 204,
  })

  setCorsHeaders(response)

  return response
}

const handler = async (req: NextRequest) => {
  const response = await fetchRequestHandler({
    allowBatching: false,
    createContext: async ({ resHeaders }) =>
      await createTRPCContext({
        headers: req.headers,
        resHeaders,
      }),
    endpoint: '/api/trpc',
    onError({ error, path, ctx }) {
      if (error.code === 'UNAUTHORIZED') {
        ctx?.session.destroy()
      }

      // A ZodError lists every issue, so its size follows the request's.
      console.error(
        `>>> tRPC Error on '${path}'`,
        error.cause instanceof z.core.$ZodError
          ? summarizeZodError(error.cause)
          : error
      )
    },
    req,
    router: appRouter,
  })

  setCorsHeaders(response)

  // Responses carry per-user data (and errors), so keep them out of shared
  // caches. A procedure can still opt in via `ctx.resHeaders`.
  if (!response.headers.has('Cache-Control')) {
    response.headers.set('Cache-Control', 'no-store')
  }

  if (env.NEXT_PUBLIC_APP_VERSION) {
    response.headers.set(APP_VERSION_HEADER_KEY, env.NEXT_PUBLIC_APP_VERSION)
  }

  return response
}

export { handler as GET, handler as POST }
