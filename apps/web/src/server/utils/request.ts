/**
 * Returns the client IP from `header`, taking the entry `hops` positions from
 * the right. Right-most entries are written by our own proxies, so the client
 * cannot spoof them. See `TRUSTED_IP_HEADER` in `env.ts` for per-platform values.
 */
export const extractIpAddress = (
  headers: Headers,
  { header, hops }: { header: string; hops: number }
): string | null => {
  const entries = (headers.get(header) ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')

  return entries.at(-hops) ?? null
}
