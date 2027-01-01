import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import createNextIntlPlugin from "next-intl/plugin";
import { apiUrl } from "./lib/api-url.ts";
import { assertVercelBuildEnvironment } from "./lib/env.ts";
import { PERMANENT_REDIRECTS } from "./lib/navigation.ts";
import { pageExtensions } from "./lib/page-extensions.ts";
import { assertPublisherIdentity } from "./lib/publisher.ts";
import { securityHeaderRules } from "./lib/security-headers.ts";

// A Vercel deployment missing a variable stops here, naming each one (story 13-01); off Vercel,
// nothing is checked and the development defaults apply.
assertVercelBuildEnvironment(process.env);
// A production deployment with the publisher still unnamed stops too (story 13-03).
assertPublisherIdentity(process.env);

const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  pageExtensions: pageExtensions(process.env.NODE_ENV),
  transpilePackages: ["@binah/ui", "@binah/shared", "@binah/openapi-client"],
  images: { remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }] },
  // Dev only: the Android emulator reaches the dev server through 10.0.2.2. Without this, Next
  // refuses its dev resources and the page never hydrates (no tap works). Ignored by `next build`.
  allowedDevOrigins: ["10.0.2.2"],
  // Dev only: Next's badge would cover a tab of the phone's bar or the bag above; errors still show without it.
  devIndicators: false,
  // Rewrites otherwise match any case (`/API/v1/…`) while proxy.ts matches exactly: a call the
  // proxy misses would reach the API without the visitor named (lib/edge.ts).
  // `proxyTimeout`: Next cuts a proxied call at 30 s by default, as long as the API waits for the
  // payment provider: « Payer » would lose an answer the API is about to give (story 08-01).
  experimental: { caseSensitiveRoutes: true, proxyTimeout: 45_000 },
  // The browser calls the API on the site's own origin, so its session cookies are
  // first-party (httpOnly, SameSite=Lax) and the page never holds a token.
  // Every answer's fixed security headers (story 13-02); each page's CSP and nonce come from proxy.ts.
  poweredByHeader: false,
  async headers() {
    return securityHeaderRules();
  },
  // Paths that moved for good (308), before any page or proxy runs.
  async redirects() {
    return PERMANENT_REDIRECTS.map((rule) => ({ ...rule }));
  },
  async rewrites() {
    return [
      { source: "/api/v1/:path*", destination: `${apiUrl()}/v1/:path*` },
      // RFC 9116's address; the file itself is a route outside the language prefixes (story 13-02).
      { source: "/.well-known/security.txt", destination: "/security.txt" },
    ];
  },
};

// Source maps go to Sentry only when SENTRY_AUTH_TOKEN is set (CI, Vercel): a build never
// needs it, and without NEXT_PUBLIC_SENTRY_DSN nothing is reported (story 14-01).
// `upload`/`injectDebugIds`, never the deprecated `disable`: its warning is printed while the
// config loads, and once `next/server` has patched the console, any print there throws (the
// AsyncLocalStorage invariant) and fails every test that imports this file.
const uploadSourceMaps = Boolean(process.env.SENTRY_AUTH_TOKEN);

export default withSentryConfig(withNextIntl(nextConfig), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  // The maps are for Sentry only: none is left in what Vercel serves (story 13-05). `delete`, never
  // the deprecated `deleteSourcemapsAfterUpload`, for the same reason as above.
  sourcemaps: { upload: uploadSourceMaps, injectDebugIds: uploadSourceMaps, delete: true },
  telemetry: false,
  silent: !process.env.CI,
});
