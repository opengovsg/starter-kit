import type { IncomingMessage } from 'node:http'

import type { Span } from 'dd-trace'
import { tracer } from 'dd-trace'

// Production should preload the tracer with
// NODE_OPTIONS='--import dd-trace/initialize.mjs' so Next.js and pino are
// instrumented from the start. init() is then a no-op and these options are
// ignored, so also set DD_PROFILING_ENABLED=true. Runtime metrics and log
// injection are on by default.
export const initTracer = () => {
  tracer.init({ profiling: true })
}

/**
 * Run `hook` on the root HTTP span and Next.js request span before they finish.
 * The APM trace list reads tags from the root HTTP span.
 */
export const onHttpServerRequest = (
  hook: (span: Span, req: IncomingMessage) => void
) => {
  const request = (span?: Span, req?: IncomingMessage) => {
    if (span && req) {
      hook(span, req)
    }
  }

  tracer.use('http', {
    server: {
      hooks: { request },
    },
  })
  tracer.use('next', { hooks: { request } })
}
