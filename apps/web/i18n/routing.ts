import { defineRouting } from "next-intl/routing";

/**
 * The site's two languages (story 12-01). Every page is prefixed, `/fr/…` and `/en/…`
 * (owner, 2026-12-11: nothing is in production, no URL to keep). An unprefixed path is
 * redirected by `proxy.ts` (`lib/locale.ts`): cookie > account > `Accept-Language` > `fr`.
 * The cookie follows the language of the last page opened (next-intl's own sync).
 */
export const routing = defineRouting({
  locales: ["fr", "en"],
  defaultLocale: "fr",
  localePrefix: "always",
  // `Secure` in production (served over https); nothing personal in it.
  localeCookie: { name: "NEXT_LOCALE", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", secure: process.env.NODE_ENV === "production" },
  // An alternate-links header on every page is SEO (hreflang), out of scope (Plus tard).
  alternateLinks: false,
});
