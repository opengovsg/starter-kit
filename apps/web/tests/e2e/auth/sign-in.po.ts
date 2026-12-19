import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'
import { expectNoA11yViolations } from '~tests/e2e/helpers/a11y.expect'

export class SignInPO {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
  }

  async goto(searchParams?: Record<string, string>) {
    const query = new URLSearchParams(searchParams).toString()
    await this.page.goto(query === '' ? '/sign-in' : `/sign-in?${query}`)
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

  async expectOtpPrompt(email: string) {
    await expect(this.otpInput(email)).toBeVisible()
    await expectNoA11yViolations(this.page)
  }

  async submitOtp(email: string, otp: string) {
    await this.otpInput(email).fill(otp)
    await this.page.getByRole('button', { name: 'Log in' }).click()
  }

  async expectEmailValid() {
    await expect(this.emailInput()).not.toHaveAttribute('aria-invalid', 'true')
    await expectNoA11yViolations(this.page)
  }

  async expectError(message: string) {
    await expect(this.page.getByText(message)).toBeVisible()
    await expectNoA11yViolations(this.page)
  }
}
