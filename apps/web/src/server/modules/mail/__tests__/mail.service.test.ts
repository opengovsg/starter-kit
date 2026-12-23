import { afterEach, describe, expect, it, vi } from 'vitest'

const mail = { body: 'Your OTP is 123456', recipient: 'a@b.com', subject: 'Hi' }

const loggedMail = {
  context: mail,
  message:
    'POSTMAN_API_KEY is missing, so the mail was logged instead of sent.',
}

const loadSendMail = async ({
  appEnv,
  nodeEnv,
}: {
  appEnv: string
  nodeEnv: string
}) => {
  vi.stubEnv('NODE_ENV', nodeEnv)
  vi.stubEnv('NEXT_PUBLIC_APP_ENV', appEnv)
  vi.stubEnv('POSTMAN_API_KEY', '')
  vi.resetModules()

  const { createBaseLogger } = await import('@acme/logging')
  const logger = createBaseLogger.system({ path: 'mail' })
  const warn = vi.spyOn(logger, 'warn').mockReturnValue()
  vi.spyOn(createBaseLogger, 'system').mockReturnValue(logger)

  const { sendMail } = await import('../mail.service')

  return { sendMail, warn }
}

describe('sendMail without POSTMAN_API_KEY', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('throws and logs nothing outside development and test environments', async () => {
    const { sendMail, warn } = await loadSendMail({
      appEnv: 'production',
      nodeEnv: 'production',
    })

    await expect(sendMail(mail)).rejects.toThrow('POSTMAN_API_KEY is not set')
    expect(warn).not.toHaveBeenCalled()
  })

  it('logs the mail under next dev', async () => {
    const { sendMail, warn } = await loadSendMail({
      appEnv: 'production',
      nodeEnv: 'development',
    })

    await sendMail(mail)

    expect(warn).toHaveBeenCalledWith(loggedMail)
  })

  it('logs the mail when the app environment is test', async () => {
    const { sendMail, warn } = await loadSendMail({
      appEnv: 'test',
      nodeEnv: 'production',
    })

    await sendMail(mail)

    expect(warn).toHaveBeenCalledWith(loggedMail)
  })
})
