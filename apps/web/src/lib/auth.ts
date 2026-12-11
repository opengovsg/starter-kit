'use client'

import { useRouter } from 'next/navigation'

import { toast } from '@opengovsg/oui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useTRPC } from '~/trpc/react'

export const useAuth = () => {
  const router = useRouter()
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  const { data: user } = useQuery(trpc.me.get.queryOptions())

  const logoutMutation = useMutation(
    trpc.auth.logout.mutationOptions({
      onSuccess: () => {
        // Drop the previous user's cached data so the next sign-in on this tab starts clean.
        queryClient.clear()
        toast.success('Successfully logged out.')
        router.refresh()
      },
    })
  )

  return { logout: logoutMutation.mutate, user }
}
