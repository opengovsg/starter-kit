import { always } from '@antithesishq/bombadil'
import {
  actions,
  extract,
  registerCustomAction,
  weighted,
} from '@antithesishq/bombadil/browser'
import { defaultActions } from '@antithesishq/bombadil/browser/defaults'

/**
 * `noHttpErrorCodes` is omitted because `/not-found` is an intentional 404.
 * Default `noConsoleErrors` is replaced because tRPC `loggerLink` logs expected
 * auth `BAD_REQUEST` as `console.error`. Custom actions run in the page and
 * cannot touch the DB.
 */

export {
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from '@antithesishq/bombadil/browser/defaults'

const EXPECTED_SIGN_IN_CONSOLE_ERROR = /auth\.email\.(?:login|verifyOtp)/u

const unexpectedConsoleErrors = extract((state) => {
  const errors: string[] = []

  for (const entry of state.console) {
    if (entry.level !== 'error') {
      continue
    }

    const message = entry.args.map((arg) => JSON.stringify(arg)).join(' ')

    if (!EXPECTED_SIGN_IN_CONSOLE_ERROR.test(message)) {
      errors.push(message)
    }
  }

  return errors
})

export const noUnexpectedConsoleErrors = always(
  () => unexpectedConsoleErrors.current.length === 0
)

const EMAIL = 'user@e2e.gov.sg'
const OTP = 'ABCDEFGH'
const OTP_SENT_TO = /Enter the OTP sent to \S+/u

const requestOtp = registerCustomAction(
  'requestOtp',
  async (document, _window, email: string) => {
    const input = emailInput(document)
    const button = buttonNamed(document, 'Get OTP')

    if (input === null || button === null) {
      throw new Error('Email step is not on screen')
    }

    setInputValue(input, email)
    button.click()
    await Promise.resolve()
  }
)

const submitOtp = registerCustomAction(
  'submitOtp',
  async (document, _window, otp: string) => {
    const input = otpInput(document)
    const button = buttonNamed(document, 'Log in')

    if (input === null || button === null) {
      throw new Error('Verify step is not on screen')
    }

    setInputValue(input, otp)
    button.click()
    await Promise.resolve()
  }
)

const wizard = extract((state) => {
  const getOtp = buttonNamed(state.document, 'Get OTP')
  const logIn = buttonNamed(state.document, 'Log in')

  return {
    canRequestOtp: getOtp !== null && isVisible(state.window, getOtp),
    canSubmitOtp: logIn !== null && isVisible(state.window, logIn),
    otpLabel: otpFieldLabel(state.document),
    path: state.window.location.pathname,
    prefixLabel:
      state.document
        .querySelector('[aria-label^="OTP prefix is"]')
        ?.getAttribute('aria-label') ?? null,
  }
})

const recover = () => {
  if (wizard.current.path !== '/sign-in') {
    return ['Wait', 'Reload', 'Back'] as const
  }

  return ['Wait', 'Reload'] as const
}

export const signInActions = weighted([
  [
    200,
    actions(() => {
      if (wizard.current.canRequestOtp) {
        return [requestOtp(EMAIL)]
      }

      if (wizard.current.canSubmitOtp) {
        return [submitOtp(OTP)]
      }

      return recover()
    }),
  ],
  [50, defaultActions],
])

export const verifyStepShowsEmailAndPrefix = always(() => {
  const { otpLabel, prefixLabel } = wizard.current

  if (otpLabel === null) {
    return true
  }

  return OTP_SENT_TO.test(otpLabel) && prefixLabel !== null
})

const isVisible = (window: Window, element: Element) => {
  const style = window.getComputedStyle(element)

  if (style.display === 'none' || style.visibility === 'hidden') {
    return false
  }

  const rect = element.getBoundingClientRect()

  return rect.width > 0 && rect.height > 0
}

const buttonNamed = (root: Document, name: string) =>
  [...root.querySelectorAll('button')].find(
    (button) => button.textContent.trim() === name
  ) ?? null

const emailInput = (root: Document) =>
  inputForLabel(root, 'Log in with a .gov.sg or whitelisted email address')

const otpInput = (root: Document) =>
  inputForLabelPrefix(root, 'Enter the OTP sent to ')

const otpFieldLabel = (root: Document) => {
  const label = [...root.querySelectorAll('label')].find((node) =>
    node.textContent.startsWith('Enter the OTP sent to ')
  )

  return label === undefined ? null : label.textContent.trim()
}

const inputForLabel = (root: Document, text: string) =>
  inputFromLabel(
    root,
    [...root.querySelectorAll('label')].find(
      (node) => node.textContent.trim() === text
    )
  )

const inputForLabelPrefix = (root: Document, prefix: string) =>
  inputFromLabel(
    root,
    [...root.querySelectorAll('label')].find((node) =>
      node.textContent.startsWith(prefix)
    )
  )

const inputFromLabel = (root: Document, label: Element | undefined) => {
  if (label === undefined) {
    return null
  }

  const id = label.getAttribute('for')

  if (id !== null) {
    const byId = root.querySelector(`#${CSS.escape(id)}`)

    return byId instanceof HTMLInputElement ? byId : null
  }

  const nested = label.querySelector('input')

  return nested instanceof HTMLInputElement ? nested : null
}

const setInputValue = (input: HTMLInputElement, value: string) => {
  const descriptor = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value'
  )

  descriptor?.set?.call(input, value)
  input.dispatchEvent(new InputEvent('input', { bubbles: true, data: value }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}
