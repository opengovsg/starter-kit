import { env } from '~/env'

export const sendMail = async (params: {
  recipient: string
  body: string
  subject: string
}): Promise<void> => {
  if (env.POSTMAN_API_KEY !== undefined && env.POSTMAN_API_KEY !== '') {
    const response = await fetch(
      'https://api.postman.gov.sg/v1/transactional/email/send',
      {
        body: JSON.stringify(params),
        headers: {
          Authorization: `Bearer ${env.POSTMAN_API_KEY}`,
          'Content-Type': 'application/json',
        },
        method: 'POST',
      }
    )

    if (!response.ok) {
      throw new Error(
        `HTTP error! status: ${response.status} ${response.statusText}`
      )
    }

    return
  }

  // Mails carry OTPs, so only print them where nobody else reads the logs:
  // `next dev`, or an environment explicitly marked as a test one (e2e runs
  // `next start`, which is a production build). Anywhere else, fail loudly.
  if (env.NODE_ENV !== 'development' && env.NEXT_PUBLIC_APP_ENV !== 'test') {
    throw new Error(
      'POSTMAN_API_KEY is not set. Set it to send mail; mail is only logged in development or when NEXT_PUBLIC_APP_ENV is test.'
    )
  }

  console.warn('POSTMAN_API_KEY missing. Logging the following mail:', params)
}
