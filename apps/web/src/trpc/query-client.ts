import { toast } from '@opengovsg/oui/toast'
import {
  defaultShouldDehydrateQuery,
  MutationCache,
  QueryCache,
  QueryClient,
} from '@tanstack/react-query'
import { isTRPCClientError } from '@trpc/client'

import { LOGIN_ROUTE, SIGN_OUT_API_ROUTE } from '~/constants'
import { trpcHandleableErrorCodeSchema } from '~/validators/trpc'

const signOut = async () => {
  try {
    await fetch(SIGN_OUT_API_ROUTE, { method: 'POST' })
  } finally {
    window.location.assign(LOGIN_ROUTE)
  }
}

const handleTRPCError = (error: Error): boolean => {
  if (!isTRPCClientError(error)) {
    return false
  }

  const result = trpcHandleableErrorCodeSchema.safeParse(error)

  if (!result.success) {
    return false
  }

  const { code } = result.data.data

  if (code === 'UNAUTHORIZED') {
    void signOut()

    return true
  }

  return false
}

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      dehydrate: {
        // Prefetched data skips HTTP, so without this a Date would hydrate as a
        // Date while its type, and every refetch, says string.
        // oxlint-disable-next-line unicorn/prefer-structured-clone, typescript/no-unsafe-return -- structuredClone keeps Dates; React Query types this as any.
        serializeData: (data) => JSON.parse(JSON.stringify(data)),
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) ||
          query.state.status === 'pending',
        shouldRedactErrors: () =>
          // We should not catch Next.js server errors
          // as that's how Next.js detects dynamic pages
          // so we cannot redact them.
          // Next.js also automatically redacts errors for us
          // with better digests.
          false,
      },
      mutations: {
        onError: (error) => {
          // UNAUTHORIZED is already handled by mutationCache.onError
          if (handleTRPCError(error)) {
            return
          }

          // Log the error to an error reporting service
          console.error('>>> Error in mutation', error)

          if (isTRPCClientError(error)) {
            const result = trpcHandleableErrorCodeSchema.safeParse(error)

            if (result.success) {
              const { code } = result.data.data

              if (code === 'FORBIDDEN') {
                toast.error('You are not allowed to perform this action.')

                return
              }

              toast.error('The requested resource was not found.')

              return
            }
          }

          // Default toast
          toast.error('An unexpected error occurred. Please try again later.')
        },
        retry: false,
      },
      queries: {
        retry: false,
        // With SSR, we usually want to set some default staleTime
        // above 0 to avoid refetching immediately on the client
        staleTime: 30 * 1000,
      },
    },
    mutationCache: new MutationCache({
      onError: (error) => {
        handleTRPCError(error)
      },
    }),
    queryCache: new QueryCache({
      onError: (error) => {
        handleTRPCError(error)
      },
    }),
  })
