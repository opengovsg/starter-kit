import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reloadVarlockEnv } from '~tests/varlock-setup'

const mail = { body: 'Your OTP is 123456', recipient: 'a@b.com', subject: 'Hi' }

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
  reloadVarlockEnv()
  vi.resetModules()
  const { sendMail } = await import('../mail.service')

  return sendMail
}

describe('sendMail without POSTMAN_API_KEY', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockReturnValue()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    reloadVarlockEnv()
    vi.restoreAllMocks()
  })

  it('throws and logs nothing outside development and test environments', async () => {
    const sendMail = await loadSendMail({
      appEnv: 'production',
      nodeEnv: 'production',
    })

    await expect(sendMail(mail)).rejects.toThrow('POSTMAN_API_KEY is not set')
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('logs the mail under next dev', async () => {
    const sendMail = await loadSendMail({
      appEnv: 'production',
      nodeEnv: 'development',
    })

    await sendMail(mail)

    expect(console.warn).toHaveBeenCalledWith(expect.any(String), mail)
  })

  it('logs the mail when the app environment is test', async () => {
    const sendMail = await loadSendMail({
      appEnv: 'test',
      nodeEnv: 'production',
    })

    await sendMail(mail)

    expect(console.warn).toHaveBeenCalledWith(expect.any(String), mail)
  })
})
