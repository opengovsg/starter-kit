'use client'

import type { PropsWithChildren } from 'react'

import { useTransition } from 'react'

import { useRouter } from 'next/navigation'

import { RouterProvider } from 'react-aria-components'

import { TRPCReactProvider } from '~/trpc/react'

declare module 'react-aria-components' {
  interface RouterConfig {
    routerOptions: NonNullable<
      Parameters<ReturnType<typeof useRouter>['push']>[1]
    >
  }
}

export const ClientProviders = ({ children }: PropsWithChildren) => {
  const router = useRouter()
  // A navigation started inside a transition keeps `isPending` true until the
  // new route has rendered, which drives the top progress bar.
  const [isPending, startTransition] = useTransition()

  return (
    <RouterProvider
      navigate={(href, options) => {
        startTransition(() => {
          router.push(href, options)
        })
      }}
    >
      {isPending && (
        <div
          aria-hidden
          className="fixed inset-x-0 top-0 z-50 h-0.75 w-0 bg-interaction-main-default motion-safe:animate-nav-progress motion-reduce:w-full"
        />
      )}
      <TRPCReactProvider>{children}</TRPCReactProvider>
    </RouterProvider>
  )
}
