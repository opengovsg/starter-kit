import type { SnapshotFrom } from 'xstate'
import { assertEvent, assign, setup } from 'xstate'

export interface VfnStepData {
  codeVerifier: string
  email: string
  otpPrefix: string
}

export interface EmailWizardInput {
  delayForResendSeconds: number
}

interface WizardClock {
  delayForResendSeconds: number
  resendTimer: number
}

/** Email has no verification payload. The key stays `undefined`, never `VfnStepData`. */
export interface EmailStateContext extends WizardClock {
  vfnStepData?: undefined
}

export interface VerifyStateContext extends WizardClock {
  vfnStepData: VfnStepData
}

export type EmailWizardContext = EmailStateContext | VerifyStateContext

export type EmailWizardEvent =
  | { type: 'OTP_SENT'; data: VfnStepData }
  | { type: 'OTP_RESENT'; data: VfnStepData }
  | { type: 'VERIFIED' }

export const emailWizardMachine = setup({
  actions: {
    assignVfnStepData: assign(({ context, event }) => {
      assertEvent(event, ['OTP_SENT', 'OTP_RESENT'])

      return {
        delayForResendSeconds: context.delayForResendSeconds,
        resendTimer: context.resendTimer,
        vfnStepData: event.data,
      }
    }),
    clearVfnStepData: assign(({ context }): EmailStateContext => ({
      delayForResendSeconds: context.delayForResendSeconds,
      resendTimer: context.resendTimer,
      vfnStepData: undefined,
    })),
    resetResendTimer: assign(({ context }) => ({
      resendTimer: context.delayForResendSeconds,
    })),
    tickResendTimer: assign(({ context }) => ({
      resendTimer: Math.max(0, context.resendTimer - 1),
    })),
  },
  guards: {
    isResendTimerRunning: ({ context }) => context.resendTimer > 1,
  },
  /* oxlint-disable typescript/no-unsafe-type-assertion, anti-slop/require-safety-comment-for-type-assertion -- XState setup() requires typed placeholders for inference. */
  types: {
    context: {} as EmailWizardContext,
    events: {} as EmailWizardEvent,
    input: {} as EmailWizardInput,
  },
  /* oxlint-enable typescript/no-unsafe-type-assertion, anti-slop/require-safety-comment-for-type-assertion */
}).createMachine({
  context: ({ input }) => ({
    delayForResendSeconds: input.delayForResendSeconds,
    resendTimer: input.delayForResendSeconds,
    vfnStepData: undefined,
  }),
  id: 'signInEmailWizard',
  initial: 'email',
  states: {
    email: {
      on: {
        OTP_SENT: { actions: 'assignVfnStepData', target: 'verify' },
      },
    },
    verify: {
      entry: 'resetResendTimer',
      initial: 'cooldown',
      on: {
        // Re-entering restarts the cooldown.
        OTP_RESENT: {
          actions: 'assignVfnStepData',
          reenter: true,
          target: 'verify',
        },
        VERIFIED: {
          actions: 'clearVfnStepData',
          target: 'email',
        },
      },
      states: {
        canResend: {},
        cooldown: {
          after: {
            1000: [
              {
                actions: 'tickResendTimer',
                guard: 'isResendTimerRunning',
                reenter: true,
                target: 'cooldown',
              },
              { actions: 'tickResendTimer', target: 'canResend' },
            ],
          },
        },
      },
    },
  },
})

export type EmailWizardSnapshot = SnapshotFrom<typeof emailWizardMachine>

type EmailStateValue = Extract<EmailWizardSnapshot['value'], 'email'>

type VerifyStateValue = Extract<
  EmailWizardSnapshot['value'],
  { verify: unknown }
>

type WithState<TSnapshot, TContext, TValue> = TSnapshot extends unknown
  ? Omit<TSnapshot, 'context' | 'value'> & {
      context: TContext
      value: TValue
    }
  : never

export type EmailStateSnapshot = WithState<
  EmailWizardSnapshot,
  EmailStateContext,
  EmailStateValue
>

export type VerifySnapshot = WithState<
  EmailWizardSnapshot,
  VerifyStateContext,
  VerifyStateValue
>

export const isVerifySnapshot = (
  snapshot: EmailWizardSnapshot
): snapshot is VerifySnapshot =>
  snapshot.matches('verify') && snapshot.context.vfnStepData !== undefined
