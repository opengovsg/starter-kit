import { LandingPageComponent } from './_components/landing-page/_page'

import { env } from '~/env'
import { getAuthedSession } from '~/server/session'

const LandingPage = async () => {
  // Might not be worth subscribing this page to be dynamically rendered just to
  // check for authentication. Remove this logic if you want to keep this as a static
  // page.
  const isAuthed = (await getAuthedSession()) !== null

  return (
    <LandingPageComponent
      appName={env.NEXT_PUBLIC_APP_NAME}
      isAuthed={isAuthed}
    />
  )
}

export default LandingPage
