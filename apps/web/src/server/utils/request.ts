import { isIP } from 'node:net'

import { env } from '~/env'

/**
 * The client address as recorded by the deployment's own edge.
 *
 * Each proxy appends the address it received the request from to
 * `x-forwarded-for`, so only the last `trustedHops` entries were written by
 * infrastructure we run; anything to their left came from the client. Headers
 * such as `cf-connecting-ip` are ignored because nothing strips them unless
 * Cloudflare fronts the app.
 *
 * `TRUSTED_PROXY_HOPS` defaults to 1, which fits Vercel (it overwrites the
 * header with the client address) and a single AWS ALB. Use 2 for CloudFront
 * in front of an ALB.
 *
 * Returns null when there is no such entry or it is not an IP address, so a
 * client can never choose an arbitrary string as its identity.
 */
export const extractIpAddress = (
  headers: Headers,
  trustedHops: number = env.TRUSTED_PROXY_HOPS
): string | null => {
  const entries = headers.get('x-forwarded-for')?.split(',') ?? []
  const address = entries.at(-trustedHops)?.trim()

  if (address === undefined || isIP(address) === 0) {
    return null
  }

  return address
}
