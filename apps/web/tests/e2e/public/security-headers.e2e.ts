import type { APIResponse } from '@playwright/test'
import { expect } from '@playwright/test'
import { test } from '~tests/e2e/test'

import { env } from '~/env'

// CI runs e2e against a production build (`next start`); HSTS is production only.
const isProductionServer = Boolean(env.CI)

const expectBaselineHeaders = (res: APIResponse) => {
  expect(res.headers()).toMatchObject({
    'permissions-policy':
      'camera=(), microphone=(), geolocation=(), browsing-topics=()',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
  })
  expect(res.headers()['strict-transport-security']).toBe(
    isProductionServer ? 'max-age=63072000; includeSubDomains' : undefined
  )
  expect(res.headers()['x-powered-by']).toBeUndefined()
}

test.describe('security headers', () => {
  test('are set on pages, with a CSP from the proxy', async ({ request }) => {
    const res = await request.get('/')
    expectBaselineHeaders(res)
    expect(res.headers()['content-security-policy']).toContain(
      "object-src 'none'"
    )
  })

  test('are set on prefetch responses, which skip the proxy', async ({
    request,
  }) => {
    const res = await request.get('/', { headers: { purpose: 'prefetch' } })
    expectBaselineHeaders(res)
  })

  test('are set on static assets', async ({ request }) => {
    const home = await request.get('/')
    const html = await home.text()

    const asset = html
      .split('"')
      .find((attr) => attr.startsWith('/_next/static/'))

    expect(asset).toBeDefined()

    const res = await request.get(asset ?? '')
    expect(res.ok()).toBe(true)
    expectBaselineHeaders(res)
  })

  test('tRPC responses are not cacheable, even errors', async ({ request }) => {
    const res = await request.get('/api/trpc/me.get')
    expect(res.status()).toBe(401)
    expect(res.headers()['cache-control']).toBe('no-store')
    expectBaselineHeaders(res)
  })
})
