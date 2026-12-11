import { healthcheck } from '~/server/modules/healthcheck/healthcheck.service'

// Dependency check for monitors. The load balancer stays on /api/health.
export const GET = async () => {
  const result = await healthcheck()

  return Response.json(result, {
    headers: { 'Cache-Control': 'no-store' },
    status: result.database === 'up' ? 200 : 503,
  })
}
