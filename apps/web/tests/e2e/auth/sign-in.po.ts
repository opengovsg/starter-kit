import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'
import { expectNoA11yViolations } from '~tests/e2e/helpers/a11y.expect'

const OTP_PREFIX_LABEL = /OTP prefix is /u
const RESEND_COOLING_DOWN = /Resend OTP in \d+s/u

export class SignInPO {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
  }

  async goto() {
    await this.page.goto('/sign-in')
  }

  private otpInput(email: string) {
    return this.page.getByLabel(`Enter the OTP sent to ${email}`)
  }

  private emailInput() {
    return this.page.getByLabel(
      'Log in with a .gov.sg or whitelisted email address'
    )
  }

  async requestOtp(email: string) {
    await this.emailInput().fill(email)
    await this.page.getByRole('button', { name: 'Get OTP' }).click()
  }

  async expectEmailStep() {
    await expect(this.emailInput()).toBeVisible()
    await expect(this.page.getByRole('button', { name: 'Log in' })).toHaveCount(
      0
    )
    await expectNoA11yViolations(this.page)
  }

  async expectOtpPrompt(email: string) {
    await expect(this.otpInput(email)).toBeVisible()
    await expectNoA11yViolations(this.page)
  }

  async otpPrefix() {
    const label = await this.page
      .getByLabel(OTP_PREFIX_LABEL)
      .getAttribute('aria-label')

    if (label === null) {
      throw new Error('OTP prefix is missing')
    }

    return label.slice('OTP prefix is '.length)
  }

  async expectOtpPrefixChangedFrom(prefix: string) {
    await expect(this.page.getByLabel(`OTP prefix is ${prefix}`)).toHaveCount(0)
    await expect(this.page.getByLabel(OTP_PREFIX_LABEL)).toBeVisible()
    await expectNoA11yViolations(this.page)
  }

  async expectResendCoolingDown() {
    await expect(
      this.page.getByRole('button', { name: RESEND_COOLING_DOWN })
    ).toBeDisabled()
    await expectNoA11yViolations(this.page)
  }

  async submitOtp(email: string, otp: string) {
    await this.otpInput(email).fill(otp)
    await this.page.getByRole('button', { name: 'Log in' }).click()
  }

  async submitOtpTwice(email: string, otp: string) {
    await this.otpInput(email).fill(otp)
    await this.page.getByRole('button', { name: 'Log in' }).dblclick()
  }

  async resendOtp() {
    await this.page
      .getByRole('button', { exact: true, name: 'Resend OTP' })
      .click()
  }

  async expectError(message: string) {
    await expect(this.page.getByText(message)).toBeVisible()
    await expectNoA11yViolations(this.page)
  }
}
