import { randomUUID } from 'node:crypto'

import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'
import { roleTag } from '~tests/e2e/helpers/auth'
import { mockTrpcFailure } from '~tests/e2e/helpers/network'
import { expectUserLastLogin } from '~tests/e2e/helpers/user.expect'
import { expectVerificationTokenCount } from '~tests/e2e/helpers/verification-token.expect'
import {
  expireVerificationToken,
  setKnownOtp,
} from '~tests/e2e/helpers/verification-token.factory'
import { test as base } from '~tests/e2e/test'

import { SignInPO } from './sign-in.po'

const test = base.extend<{ signIn: SignInPO }>({
  signIn: async ({ page }, provide) => {
    await provide(new SignInPO(page))
  },
})

const uniqueEmail = () => `sign-in-${randomUUID()}@e2e.gov.sg`
const adminUrl = /\/admin$/u
const wrongOtp = 'AAAAAAAA'

const invalidOrExpiredOtp =
  'Token is invalid or has expired. Please request a new OTP.'

const tooManyAttempts =
  'Wrong OTP was entered too many times. Please request a new OTP.'

const resendTestTimeoutMs = 90_000
const notificationsRegion = /Notifications/u

// Each test gets its own forwarded IP so sign-in calls do not share a bucket.
const isolateClient = async (page: Page) => {
  await page.context().setExtraHTTPHeaders({
    'x-forwarded-for': `e2e-${randomUUID()}`,
  })
}

const unexpectedErrorToast =
  'An unexpected error occurred. Please try again later.'

const dismissToasts = async (page: Page) => {
  const region = page.getByRole('region', { name: notificationsRegion })

  if ((await region.count()) === 0) {
    return
  }

  await region.evaluate((root) => {
    for (const button of root.querySelectorAll('button')) {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    }
  })
  await expect(page.getByText(unexpectedErrorToast)).toHaveCount(0)
}

const openVerifyStep = async (signIn: SignInPO, email: string) => {
  await signIn.goto()
  await signIn.requestOtp(email)
  await signIn.expectOtpPrompt(email)
}

test('signs in with email OTP', async ({ page, signIn }) => {
  const email = uniqueEmail()
  await signIn.goto()

  await signIn.requestOtp(email)
  await signIn.expectOtpPrompt(email)
  await signIn.submitOtp(email, await setKnownOtp(email))

  await expect(page).toHaveURL(adminUrl)
  await expectUserLastLogin(email)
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

test('rejects an email outside .gov.sg', async ({ signIn }) => {
  await signIn.goto()
  await signIn.requestOtp('person@example.com')
  await signIn.expectError('Please enter a valid .gov.sg email address.')
  await signIn.expectEmailStep()
})

test('shows an error for the wrong OTP', async ({ page, signIn }) => {
  await isolateClient(page)
  const email = uniqueEmail()
  await openVerifyStep(signIn, email)
  await setKnownOtp(email)
  await signIn.submitOtp(email, wrongOtp)
  await signIn.expectError(invalidOrExpiredOtp)
  await signIn.expectOtpPrompt(email)
})

test('shows an error for an expired OTP', async ({ page, signIn }) => {
  await isolateClient(page)
  const email = uniqueEmail()
  await openVerifyStep(signIn, email)
  const otp = await setKnownOtp(email)
  await expireVerificationToken(email)
  await signIn.submitOtp(email, otp)
  await signIn.expectError(invalidOrExpiredOtp)
  await signIn.expectOtpPrompt(email)
})

test('locks out after too many wrong OTPs', async ({ page, signIn }) => {
  await isolateClient(page)
  const email = uniqueEmail()
  await openVerifyStep(signIn, email)
  await setKnownOtp(email)

  for (let attempt = 0; attempt < 5; attempt += 1) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- each attempt must finish before the next counts
    await signIn.submitOtp(email, wrongOtp)
  }

  await dismissToasts(page)
  await signIn.expectError(invalidOrExpiredOtp)
  await signIn.submitOtp(email, wrongOtp)
  await dismissToasts(page)
  await signIn.expectError(tooManyAttempts)
  await signIn.expectOtpPrompt(email)
})

test('resends an OTP after the cooldown', async ({ page, signIn }) => {
  test.setTimeout(resendTestTimeoutMs)
  await isolateClient(page)
  const email = uniqueEmail()
  await openVerifyStep(signIn, email)
  await signIn.expectResendCoolingDown()
  const prefix = await signIn.otpPrefix()

  await signIn.resendOtp()
  await signIn.expectOtpPrefixChangedFrom(prefix)
  await signIn.submitOtp(email, await setKnownOtp(email))

  await expect(page).toHaveURL(adminUrl)
  await expectUserLastLogin(email)
})

test('signs in when Log in is double-clicked', async ({ page, signIn }) => {
  await isolateClient(page)
  const email = uniqueEmail()
  await openVerifyStep(signIn, email)
  await signIn.submitOtpTwice(email, await setKnownOtp(email))

  await expect(page).toHaveURL(adminUrl)
  await expectUserLastLogin(email)
})

test('drops back to the email step when reloaded during verify', async ({
  page,
  signIn,
}) => {
  await isolateClient(page)
  const email = uniqueEmail()
  await openVerifyStep(signIn, email)

  await page.reload()

  await signIn.expectEmailStep()
  await expectVerificationTokenCount(email, 1)
})

test('shows the error when verifying an OTP fails', async ({
  page,
  signIn,
}) => {
  await isolateClient(page)
  const email = uniqueEmail()
  await openVerifyStep(signIn, email)
  await mockTrpcFailure(
    page,
    'auth.email.verifyOtp',
    'Verification is unavailable'
  )
  await signIn.submitOtp(email, await setKnownOtp(email))
  await signIn.expectError('Verification is unavailable')
  await signIn.expectOtpPrompt(email)
})

test.describe('signed in', { tag: roleTag('user') }, () => {
  test('redirects a signed-in visit to sign-in', async ({ page, signIn }) => {
    await signIn.goto()
    await expect(page).toHaveURL(adminUrl)
  })
})
