import { useState } from 'react'

import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from '@opengovsg/oui'
import { Button } from '@opengovsg/oui/button'
import { useMutation } from '@tanstack/react-query'
import { useQueryState } from 'nuqs'
import { Controller, useForm } from 'react-hook-form'

import type { VfnStepData } from '../context'
import { useSignInWizard } from '../context'

import { TextField } from '@acme/ui/text-field'
import { useTRPC } from '~/trpc/react'
import { emailSignInSchema } from '~/validators/auth'

interface EmailStepProps {
  onNext: ({ email, otpPrefix, codeChallenge }: VfnStepData) => void
}

export const EmailStep = ({ onNext }: EmailStepProps) => {
  const { newChallenge } = useSignInWizard()
  const [newChallengePending, setNewChallengePending] = useState(false)

  const { handleSubmit, setError, control } = useForm({
    defaultValues: {
      email: '',
    },
    resolver: zodResolver(emailSignInSchema.omit({ codeChallenge: true })),
  })

  const [queryError, setQueryError] = useQueryState('error', {
    defaultValue: '',
  })

  const trpc = useTRPC()

  const loginMutation = useMutation(
    trpc.auth.email.login.mutationOptions({
      onError: (error) => {
        setError('email', { message: error.message })
      },
      onMutate: async () => {
        await setQueryError('')
      },
      onSuccess: (res, req) => {
        onNext({
          codeChallenge: req.codeChallenge,
          email: res.email,
          otpPrefix: res.otpPrefix,
        })
      },
    })
  )

  const isPending = loginMutation.isPending || newChallengePending

  const handleFormSubmit = async ({ email }: { email: string }) => {
    if (isPending) {
      return
    }

    setNewChallengePending(true)
    let codeChallenge: string | undefined

    try {
      codeChallenge = await newChallenge()
    } catch (error) {
      console.error(error)
    }

    setNewChallengePending(false)

    if (codeChallenge === undefined) {
      toast.error(
        'Something went wrong generating a sign-in challenge. Please try again.'
      )

      return
    }

    loginMutation.mutate({ codeChallenge, email })
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void handleSubmit(handleFormSubmit)(event)
      }}
      className="flex flex-1 flex-col gap-4"
    >
      <Controller
        control={control}
        name="email"
        render={({ field, fieldState: { error } }) => (
          <TextField
            size="xs"
            inputProps={{
              'data-testid': 'sign-in-email',
              placeholder: 'e.g. jane@data.gov.sg',
            }}
            errorMessage={error?.message ?? queryError}
            isRequired
            isInvalid={error !== undefined || queryError !== ''}
            {...field}
            label="Log in with a .gov.sg or whitelisted email address"
          />
        )}
      />
      <Button
        size="sm"
        isPending={isPending}
        type="submit"
        data-testid="sign-in-get-otp"
      >
        Get OTP
      </Button>
    </form>
  )
}
