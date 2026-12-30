import { z } from 'zod'

/**
 * A date sent over tRPC: an ISO string on the wire, a `Date` in the procedure.
 * Send it with `date.toISOString()`.
 */
export const dateInput = z.iso.datetime().transform((value) => new Date(value))
