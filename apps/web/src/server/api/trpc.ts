/**
 * YOU PROBABLY DON'T NEED TO EDIT THIS FILE, UNLESS:
 * 1. You want to modify request context (see Part 1).
 * 2. You want to create a new middleware or type of procedure (see Part 3).
 *
 * TL;DR - This is where all the tRPC server stuff is created and plugged in. The pieces you will
 * need to use are documented accordingly near the end.
 */
import { initTRPC, TRPCError } from '@trpc/server'
import { getHTTPStatusCodeFromError } from '@trpc/server/http'
import { RateLimiterRes } from 'rate-limiter-flexible'
import { deserialize, serialize } from 'superjson'
import { z } from 'zod'

import {
  checkRateLimit,
  createRateLimitFingerprint,
} from '../modules/rate-limit/rate-limit.service'
import type { RateLimiterConfig } from '../modules/rate-limit/types'
import { getSession } from '../session'
import { extractIpAddress } from '../utils/request'
import {
  flattenZodError,
  MAX_ERROR_MESSAGE_LENGTH,
  summarizeZodError,
  truncate,
} from '../utils/zod-error'
import { deserializeInput } from './deserialize-input'
import { tracingMiddleware } from './tracing'

import { env } from '~/env'
import { createLogger } from '~/lib/logger'

/**
 * 1. CONTEXT
 *
 * This section defines the "contexts" that are available in the backend API.
 *
 * These allow you to access things when processing a request, like the session, etc.
 *
 * This helper generates the "internals" for a tRPC context. The API handler and RSC clients each
 * wrap this and provides the required context.
 *
 * @see https://trpc.io/docs/server/context
 */
export const createTRPCContext = async ({
  headers,
  resHeaders,
}: {
  headers: Headers
  // resHeaders may not exist if called directly from RSC without an active request
  resHeaders?: Headers
}) => {
  // Pass in base context
  // Logger is created in the context so functions relying on the context will
  // be provided a base logger even without `loggerMiddleware`, which adds the
  // the proper procedure path to the logs.
  // This is useful for functions such as a rate limiter middleware, which may
  // or may not have been chained with the logger middleware.
  const logger = createLogger({ headers, path: 'trpc' })

  const session = await getSession()

  return {
    headers,
    logger,
    resHeaders,
    session,
  }
}

const INTERNAL_SERVER_ERROR_MESSAGE = 'Internal server error'

interface Meta {
  // Rate limit options for this procedure. If null, rate limiting is disabled.
  // Defaults to empty object, which applies default rate limiting.
  rateLimitOptions?: RateLimiterConfig | null
}

/**
 * 2. INITIALIZATION
 *
 * This is where the tRPC API is initialized, connecting the context and transformer. We also parse
 * ZodErrors so that you get typesafety on the frontend if your procedure fails due to validation
 * errors on the backend.
 */
const t = initTRPC
  .context<typeof createTRPCContext>()
  .meta<Meta>()
  .create({
    defaultMeta: {
      rateLimitOptions: {},
    },
    errorFormatter(opts) {
      const { error } = opts
      const formattedError = opts.shape

      const zodError =
        error.cause instanceof z.core.$ZodError ? error.cause : undefined

      // Outside production tRPC adds the stack, which for a validation error
      // repeats every issue in its message, so its size follows the request's.
      const { stack, ...data } = formattedError.data

      return {
        ...formattedError,
        // tRPC wraps an unexpected throw, such as a Prisma or runtime error, in
        // an INTERNAL_SERVER_ERROR that carries the thrown message, which can
        // describe internals. The full error is still logged.
        message:
          data.httpStatus >= 500
            ? INTERNAL_SERVER_ERROR_MESSAGE
            : truncate(formattedError.message, MAX_ERROR_MESSAGE_LENGTH),
        data: {
          ...data,
          ...(stack !== undefined && !zodError && { stack }),
          zodError: zodError ? flattenZodError(zodError) : null,
        },
      }
    },
    transformer: {
      input: {
        deserialize: deserializeInput,
        serialize,
      },
      output: {
        deserialize,
        serialize,
      },
    },
  })

/**
 * Create a server-side caller.
 *
 * @see https://trpc.io/docs/server/server-side-calls
 */
export const { createCallerFactory } = t

/**
 * 3. ROUTER & PROCEDURE (THE IMPORTANT BIT)
 *
 * These are the pieces you use to build your tRPC API. You should import these a lot in the
 * "/src/server/api/routers" directory.
 */

/**
 * This is how you create new routers and sub-routers in your tRPC API.
 *
 * @see https://trpc.io/docs/router
 */
export const createTRPCRouter = t.router

const loggerMiddleware = t.middleware(async ({ ctx, next, path }) => {
  const start = performance.now()

  // Rebuild the logger so the procedure path lands in the root `path` field
  // (not the action) and the session is surfaced as user_id / correlation_id.
  const logger = createLogger({
    headers: ctx.headers,
    path,
    sessionId: ctx.session.sessionId,
    userId: ctx.session.userId,
  }).scope({ action: 'request' })

  // oxlint-disable-next-line node/callback-return -- tRPC middleware must await before logging the result.
  const result = await next({
    ctx: { logger },
  })

  const end = performance.now()
  const durationInMs = Math.round(end - start)

  if (result.ok) {
    logger.info({
      merged: {
        durationInMs,
        statusCode: 200,
      },
      message: 'Request OK',
    })
  } else {
    const statusCode = getHTTPStatusCodeFromError(result.error)

    // A validation error's message and cause list every issue, so their size
    // follows the request's. Log a bounded summary in place of the ZodError.
    const zodError =
      result.error.cause instanceof z.core.$ZodError
        ? result.error.cause
        : undefined

    // Keep the message stable for aggregation; the error (and its message)
    // travel in the `error` field.
    const logPayload = {
      ...(zodError && {
        context: { validation: summarizeZodError(zodError) },
      }),
      error: zodError
        ? new TRPCError({
            code: result.error.code,
            message: truncate(result.error.message, MAX_ERROR_MESSAGE_LENGTH),
          })
        : result.error,
      merged: {
        durationInMs,
        statusCode,
      },
      message: 'Request failed',
    }

    if (statusCode >= 500) {
      logger.error(logPayload)
    } else {
      logger.warn(logPayload)
    }
  }

  return result
})

const rateLimitMiddleware = t.middleware(async ({ ctx, next, meta, path }) => {
  const rateLimitOptions =
    meta?.rateLimitOptions === undefined ? {} : meta.rateLimitOptions

  if (rateLimitOptions === null) {
    return await next()
  }

  if (env.NODE_ENV === 'test') {
    return await next()
  }

  const ipAddress = extractIpAddress(ctx.headers)

  if (ipAddress === null && ctx.session.userId === undefined) {
    // Every such request shares one bucket. Expected for health probes that
    // skip the edge; for user traffic, TRUSTED_PROXY_HOPS is set wrong.
    ctx.logger.warn({
      message: 'No client IP in x-forwarded-for, using the shared bucket',
    })
  }

  try {
    await checkRateLimit({
      key: createRateLimitFingerprint({
        ipAddress,
        path,
        userId: ctx.session.userId,
      }),
      options: rateLimitOptions,
    })

    return await next()
  } catch (error) {
    // Handle rate limit error separately to add rate limit headers
    if (error instanceof RateLimiterRes) {
      ctx.resHeaders?.set(
        'Retry-After',
        String(Math.ceil(error.msBeforeNext / 1000))
      )
      ctx.resHeaders?.set(
        'X-RateLimit-Reset',
        String(Math.ceil((Date.now() + error.msBeforeNext) / 1000))
      )
      throw new TRPCError({
        code: 'TOO_MANY_REQUESTS',
        message: `Rate limit exceeded. Try again in ${Math.ceil(
          error.msBeforeNext / 1000
        )} seconds.`,
      })
    }

    throw error
  }
})

const authMiddleware = t.middleware(async ({ ctx, next }) => {
  if (ctx.session.userId === undefined || ctx.session.userId === '') {
    throw new TRPCError({ code: 'UNAUTHORIZED' })
  }

  return await next({
    ctx: {
      // infers the `session` as non-nullable
      session: { ...ctx.session, userId: ctx.session.userId },
    },
  })
})

const defaultProcedure = t.procedure
  .use(tracingMiddleware)
  .use(loggerMiddleware)
  .use(rateLimitMiddleware)

/**
 * Public (unauthenticated) procedure
 *
 * This is the base piece you use to build new queries and mutations on your tRPC API. It does not
 * guarantee that a user querying is authorized, but you can still access user session data if they
 * are logged in.
 */
export const publicProcedure = defaultProcedure

/**
 * Protected (authenticated) procedure
 *
 * If you want a query or mutation to ONLY be accessible to logged in users, use this. It verifies
 * the session is valid and guarantees `ctx.session.user` is not null.
 *
 * @see https://trpc.io/docs/procedures
 */
export const protectedProcedure = defaultProcedure.use(authMiddleware)
