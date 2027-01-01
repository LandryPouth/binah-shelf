import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { routing } from "@/i18n/routing";
import { edgeHeaders, PATH_HEADER } from "@/lib/edge";
import { accountLocaleOfToken, LOCALE_COOKIE, localeOfPath, pickLocale, withLocale } from "@/lib/locale";
import { contentSecurityPolicy, CSP_HEADER, cspHeaderName, newNonce, NONCE_HEADER } from "@/lib/security-headers";

const intl = createMiddleware(routing);

/** The API's access cookie (`lib/session.ts`): only its `locale` claim is read here. */
const ACCESS_COOKIE = "access_token";

/**
 * Every browser call to the API names the visitor (`lib/edge.ts`) before the rewrite
 * forwards it. Every page is prefixed with its language (story 12-01): an unprefixed path
 * (`/`, an old emailed link) is redirected, path and query kept, to the language picked by
 * `pickLocale` (cookie > account > `Accept-Language` > `fr`). A prefixed page goes through
 * next-intl's middleware, and learns its own address (`x-binah-path`, prefix included), so its
 * guard can send a signed-out visitor to `/<locale>/login?next=<that page>` (`lib/session.ts`).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return NextResponse.next({ request: { headers: edgeHeaders(request.headers) } });
  }
  if (!localeOfPath(pathname)) {
    const locale = pickLocale({
      cookie: request.cookies.get(LOCALE_COOKIE)?.value,
      account: accountLocaleOfToken(request.cookies.get(ACCESS_COOKIE)?.value),
      acceptLanguage: request.headers.get("accept-language"),
    });
    const target = request.nextUrl.clone();
    target.pathname = withLocale(pathname, locale);
    target.search = search;
    const redirect = NextResponse.redirect(target);
    // The target depends on this visitor's cookie, token and languages: no shared cache keeps it.
    redirect.headers.set("Cache-Control", "private, no-store");
    redirect.headers.set("Vary", "Cookie, Accept-Language");
    return redirect;
  }
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, pathname + search);
  // A forged CSP or nonce from the browser never reaches the page.
  headers.delete(NONCE_HEADER);
  headers.delete("content-security-policy");
  headers.delete("content-security-policy-report-only");
  const csp = pagePolicy(request);
  if (csp) {
    headers.set(NONCE_HEADER, csp.nonce);
    headers.set(csp.header, csp.value);
  }
  return withPolicy(pageResponse(request, headers), csp);
}

type PagePolicy = { header: string; value: string; nonce: string };

/** This page's policy and nonce, or null in development (no CSP there). */
function pagePolicy(request: NextRequest): PagePolicy | null {
  const header = cspHeaderName();
  if (!header) return null;
  const nonce = newNonce();
  const value = contentSecurityPolicy(nonce, { https: request.nextUrl.protocol === "https:", enforced: header === CSP_HEADER });
  return { header, nonce, value };
}

function withPolicy(response: NextResponse, csp: PagePolicy | null): NextResponse {
  if (csp) response.headers.set(csp.header, csp.value);
  return response;
}

function pageResponse(request: NextRequest, headers: Headers): NextResponse {
  const response = intl(new NextRequest(request.url, { headers, method: request.method }));
  // next-intl answers a path it cannot decode with a bare `next()`, which would forward the
  // browser's own headers, a forged `x-binah-path` included: forward the proxy's instead.
  if (!response.headers.has("x-middleware-override-headers") && response.headers.has("x-middleware-next")) {
    const forwarded = NextResponse.next({ request: { headers } });
    response.headers.forEach((value, key) => {
      if (!forwarded.headers.has(key)) forwarded.headers.set(key, value);
    });
    return forwarded;
  }
  return response;
}

/**
 * The API rewrite, and every page: not Next's own files (`_next/`, `_vercel/`), not the folders
 * `/api/` and `/webhooks/` of this server, not a file served by name (`PROXY_SKIPPED_FILES`,
 * `lib/security-headers.ts`). A dot in an address skips nothing: `/fr/seller/books/a.b` and
 * `/%66r/books/a.b` go through, so every page has its policy and nonce, and its `x-binah-path` is
 * always the proxy's, never one the browser sent (review 12-01).
 */
export const config = {
  matcher: [
    "/api/v1/:path*",
    "/((?!(?:api|_next|_vercel|webhooks)/|(?:favicon\\.ico|icon\\.svg|apple-icon\\.png|robots\\.txt|sitemap\\.xml|security\\.txt|\\.well-known/security\\.txt|(?:brand|hero-books|providers|seed/listings)/[^/]+\\.(?:png|jpe?g|svg|webp|md))$).*)",
  ],
};
