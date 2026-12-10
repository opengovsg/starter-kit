import { redirect } from 'next/navigation'

import { SignInPageComponent } from './_components/_page'

import { JavaScriptRequiredNotice } from '~/app/_components/javascript-required-notice'
import { AUTHED_ROOT_ROUTE } from '~/constants'
import { getAuthedSession } from '~/server/session'

const SignInPage = async () => {
  // Checks the session row, not the cookie, so a revoked cookie can't bounce
  // between here and the authed layout.
  if ((await getAuthedSession()) !== null) {
    redirect(AUTHED_ROOT_ROUTE)
  }

  return (
    <>
      <JavaScriptRequiredNotice />
      <SignInPageComponent />
    </>
  )
}

export default SignInPage
