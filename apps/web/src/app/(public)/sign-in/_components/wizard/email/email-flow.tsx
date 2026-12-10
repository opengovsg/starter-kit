'use client'

import { EmailStep } from './email-step'
import { EmailWizard } from './email-wizard.context'
import { isVerifySnapshot } from './email-wizard.machine'
import { VerificationStep } from './verification-step'

export const EmailFlow = () => {
  const actorRef = EmailWizard.useActorRef()

  const vfnStepData = EmailWizard.useSelector((state) =>
    isVerifySnapshot(state) ? state.context.vfnStepData : undefined
  )

  if (vfnStepData !== undefined) {
    return <VerificationStep vfnStepData={vfnStepData} />
  }

  return (
    <EmailStep
      onNext={(data) => {
        actorRef.send({ data, type: 'OTP_SENT' })
      }}
    />
  )
}
