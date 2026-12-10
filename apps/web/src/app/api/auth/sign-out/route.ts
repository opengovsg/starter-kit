import { redirect } from 'next/navigation'

import { LOGIN_ROUTE } from '~/constants'
import { destroySession, getSession } from '~/server/session'

export const POST = async () => {
  await destroySession(await getSession())
  redirect(LOGIN_ROUTE)
}
