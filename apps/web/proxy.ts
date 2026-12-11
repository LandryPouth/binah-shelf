import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { routing } from "@/i18n/routing";
import { edgeHeaders, PATH_HEADER } from "@/lib/edge";
import { accountLocaleOfToken, LOCALE_COOKIE, localeOfPath, pickLocale, withLocale } from "@/lib/locale";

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
    return NextResponse.redirect(target);
  }
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, pathname + search);
  return intl(new NextRequest(request.url, { headers, method: request.method }));
}

/**
 * The API rewrite, and every page: not Next's own files (`_next/`, `_vercel/`), not the folders
 * `/api/` and `/webhooks/` of this server, not a file of `public/` (a path with a dot outside
 * `/fr/` and `/en/`). A page whose address holds a dot (`/fr/seller/books/a.b`) still goes through,
 * so its `x-binah-path` is always the proxy's, never one the browser sent (review 12-01).
 */
export const config = {
  matcher: ["/api/v1/:path*", "/((?!api/|_next/|_vercel/|webhooks/)(?!(?!fr/|en/)[^?]*\\.).*)"],
};
