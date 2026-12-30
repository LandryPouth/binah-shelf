/*
 * The web's security headers (story 13-02), in one place: the per-request Content-Security-Policy
 * the proxy sets on every page, and the fixed headers `next.config.ts` adds to every answer.
 *
 * Development keeps today's behaviour (no CSP): Next's overlay and hot reload need `eval` and
 * inline code. Elsewhere the CSP is report-only (preview) until `CSP_ENFORCE=true` (production),
 * so a violation the preview shows can be fixed before it blocks anything.
 */

type Env = Record<string, string | undefined>;

export const CSP_HEADER = "Content-Security-Policy";
export const CSP_REPORT_ONLY_HEADER = "Content-Security-Policy-Report-Only";
/** The request header a server component reads the page's nonce from (Next's documented name). */
export const NONCE_HEADER = "x-nonce";

/** Cloudinary: delivered images, and the signed uploads the browser posts (story 04-03). */
const CLOUDINARY_IMAGES = "https://res.cloudinary.com";
const CLOUDINARY_UPLOADS = "https://api.cloudinary.com";

/** A fresh, unguessable nonce: 128 random bits, base64. Never reused, never cached (pages are dynamic). */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/** Which CSP header a page carries here: none in development, enforced only with `CSP_ENFORCE=true`. */
export function cspHeaderName(env: Env = process.env): string | null {
  if (env.NODE_ENV === "development") return null;
  return env.CSP_ENFORCE?.trim() === "true" ? CSP_HEADER : CSP_REPORT_ONLY_HEADER;
}

/** The origin errors are sent to (Sentry's ingest, EU), read from the DSN; none without a DSN. */
export function sentryIngestOrigin(env: Env = process.env): string | null {
  const dsn = env.NEXT_PUBLIC_SENTRY_DSN?.trim();
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * The page's policy. Scripts: only those carrying this request's nonce, and what they load
 * (`strict-dynamic`: Next's chunks); never `unsafe-inline` nor `unsafe-eval`. Styles keep
 * `unsafe-inline`: the server-rendered HTML carries `style` attributes (Radix positions, progress
 * bars) that no nonce can cover, and a style cannot run code. Images: the site, Cloudinary, and
 * the `blob:`/`data:` previews of a photo being picked. Calls: the site (the API is reached through
 * its `/api/v1` rewrite), Cloudinary's upload endpoint, Sentry's ingest. Nothing may frame a page.
 * `https` adds `upgrade-insecure-requests` (never on a plain-http local check).
 */
export function contentSecurityPolicy(nonce: string, options: { https: boolean }, env: Env = process.env): string {
  const sentry = sentryIngestOrigin(env);
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    ["script-src", "'self'", `'nonce-${nonce}'`, "'strict-dynamic'"],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "data:", "blob:", CLOUDINARY_IMAGES],
    ["font-src", "'self'"],
    ["connect-src", "'self'", CLOUDINARY_UPLOADS, ...(sentry ? [sentry] : [])],
    ["media-src", "'self'", "blob:"],
    ["worker-src", "'self'", "blob:"],
    ["manifest-src", "'self'"],
    ["frame-src", "'none'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
  ];
  if (options.https) directives.push(["upgrade-insecure-requests"]);
  return directives.map((directive) => directive.join(" ")).join("; ");
}

/**
 * The camera is allowed to the site itself on every page, never to a third party; the microphone, the
 * location and the rest to nobody. Not « on the seller's pages only »: the browser keeps the policy of
 * the document it loaded, and the site's links load none, so a seller who enters by `/fr` would reach
 * the studio's barcode scanner (story 15-10) with the camera refused. The person is still asked.
 */
export const PERMISSIONS_POLICY =
  "camera=(self), accelerometer=(), autoplay=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()";

/**
 * What an answer the proxy does not stamp carries (a file, `/foo.bar` and its 404). The page's policy
 * replaces it, and holds the same three directives: were both sent, nothing would change.
 */
export const FALLBACK_CSP = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'";

type Header = { key: string; value: string };

/**
 * The fixed headers of every answer (`next.config.ts` `headers()`). HSTS a year, subdomains
 * included, and the minimal CSP, outside development (a browser ignores HSTS over plain http anyway).
 */
export function staticSecurityHeaders(env: Env = process.env): Header[] {
  const headers: Header[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
  ];
  if (env.NODE_ENV !== "development")
    headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }, { key: CSP_HEADER, value: FALLBACK_CSP });
  return headers;
}

/** `next.config.ts` `headers()`: one rule for every path. */
export function securityHeaderRules(env: Env = process.env): { source: string; headers: Header[] }[] {
  return [{ source: "/:path*", headers: staticSecurityHeaders(env) }];
}
