import { randomUUID } from 'node:crypto'

import { expect } from '@playwright/test'
import { mockTrpcFailure } from '~tests/e2e/helpers/network'
import { expectUserLastLogin } from '~tests/e2e/helpers/user.expect'
import { setKnownOtp } from '~tests/e2e/helpers/verification-token.factory'
import { test as base } from '~tests/e2e/test'

import { SignInPO } from './sign-in.po'

const test = base.extend<{ signIn: SignInPO }>({
  signIn: async ({ page }, provide) => {
    await provide(new SignInPO(page))
  },
})

const uniqueEmail = () => `sign-in-${randomUUID()}@e2e.gov.sg`
const adminUrl = /\/admin$/u
const signInUrl = /\/sign-in/u

test('signs in with email OTP', async ({ page, signIn }) => {
  const email = uniqueEmail()
  await signIn.goto()

  await signIn.requestOtp(email)
  await signIn.expectOtpPrompt(email)
  await signIn.submitOtp(email, await setKnownOtp(email))

  await expect(page).toHaveURL(adminUrl)
  await expectUserLastLogin(email)
})

test('signs out and revokes the session', async ({
  admin,
  context,
  page,
  signIn,
}) => {
  // Signs in for itself: signing out a shared role session would break the
  // tests running in parallel on it.
  const email = uniqueEmail()
  await signIn.goto()
  await signIn.requestOtp(email)
  await signIn.expectOtpPrompt(email)
  await signIn.submitOtp(email, await setKnownOtp(email))
  await expect(page).toHaveURL(adminUrl)

  const signedInCookies = await context.cookies()

  await admin.openAccountMenu()
  await admin.signOut()
  await expect(page).toHaveURL(signInUrl)

  // The session is deleted server-side, so replaying the old cookie fails.
  await context.addCookies(signedInCookies)
  await admin.goto()
  await expect(page).toHaveURL(signInUrl)
})

test('shows the error when requesting an OTP fails', async ({
  page,
  signIn,
}) => {
  await mockTrpcFailure(page, 'auth.email.login', 'Email service is down')
  await signIn.goto()
  await signIn.requestOtp(uniqueEmail())
  await signIn.expectError('Email service is down')
})

test('ignores an error message injected through the URL', async ({
  page,
  signIn,
}) => {
  const injected = 'Call 1800 000 0000 to verify your account'
  const email = uniqueEmail()
  await signIn.goto({ error: injected })

  await expect(page.getByText(injected)).toBeHidden()
  await signIn.expectEmailValid()

  await signIn.requestOtp(email)
  await signIn.expectOtpPrompt(email)
})
