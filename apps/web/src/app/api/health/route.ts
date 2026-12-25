// Liveness check for the load balancer. Must not depend on the database or Redis,
// or a short dependency outage marks every task unhealthy and restarts them all.
// Dependency checks live in /api/health/ready.
export const GET = () =>
  new Response('OK', {
    headers: { 'Cache-Control': 'no-store' },
  })
