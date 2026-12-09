import type { Page } from '@playwright/test'

export const mockTrpcFailure = async (
  page: Page,
  procedure: string,
  message: string
) => {
  await page.route(`**/api/trpc/${procedure}*`, async (route) => {
    await route.fulfill({
      // No data transformer, so tRPC errors are plain JSON with no { json }
      // envelope.
      body: JSON.stringify({
        error: {
          code: -32_603,
          data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: 500 },
          message,
        },
      }),
      contentType: 'application/json',
      status: 500,
    })
  })
}
