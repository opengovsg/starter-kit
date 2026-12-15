import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)

// Import env files to validate at build time. Use jiti so we can load .ts files in here.
/** @type {typeof import('./src/env')} */
const { env } = await jiti.import('./src/env')

/** @type {import("next").NextConfig} */
const config = {
  experimental: {
    // Limits body size in our endpoints.
    // Only affects route matches in proxy.ts, so you must be careful to not remove matches in that file
    // or the limit can be bypassed and cause OOM server crashes.
    proxyClientMaxBodySize: '2mb',
    // TypeScript 7 no longer ships the compiler API Next.js used internally;
    // this runs the local `tsc` CLI instead. Requires Next.js >=16.2.12.
    useTypeScriptCli: true,
  },
  /** Enables hot reloading for local packages without a build step */
  transpilePackages: [
    '@acme/db',
    '@acme/ui',
    '@acme/validators',
    '@acme/logging',
    '@acme/redis',
    '@acme/common',
  ],

  reactCompiler: true,

  poweredByHeader: false,

  // Baseline security headers for every response. The CSP is set per request
  // in src/proxy.ts because it carries a nonce.
  headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(), geolocation=(), browsing-topics=()',
          },
          // Covers prefetch responses, which skip the proxy and so its CSP
          // frame-ancestors directive.
          { key: 'X-Frame-Options', value: 'DENY' },
          // Production only, so `next dev` over https never pins localhost.
          ...(env.NODE_ENV === 'production'
            ? [
                {
                  key: 'Strict-Transport-Security',
                  value: 'max-age=63072000; includeSubDomains',
                },
              ]
            : []),
        ],
      },
    ]
  },

  /** We already do linting and typechecking as separate tasks in CI */
  typescript: { ignoreBuildErrors: true },

  // If deploying to AWS, set deploymentId to a unique value for each deployment, e.g. from git sha or CI build number
  deploymentId: undefined,
  // If deploying to AWS, set output to 'standalone'
  output: undefined,
}

export default config
