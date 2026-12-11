/**
 * The site's languages and the one rule that picks one for an unprefixed path (story 12-01).
 * Pure: `proxy.ts`, the guards and the language switcher call it; no next-intl, no React.
 */
export const LOCALES = ["fr", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";
/** next-intl's cookie (`i18n/routing.ts`): the language this browser last chose or opened. */
export const LOCALE_COOKIE = "NEXT_LOCALE";

export const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && (LOCALES as readonly string[]).includes(value);

const PREFIX = /^\/(fr|en)(?=\/|$|\?|#)/;

/** The language a path is prefixed with, if any: `/en/books/x` → `en`. */
export function localeOfPath(path: string): Locale | undefined {
  return PREFIX.exec(path)?.[1] as Locale | undefined;
}

/** The path without its language prefix, query kept: `/en/account?x` → `/account?x`, `/en` → `/`. */
export function withoutLocale(path: string): string {
  const rest = path.replace(PREFIX, "");
  return rest === "" || rest.startsWith("?") || rest.startsWith("#") ? `/${rest}` : rest;
}

/** The same page in `locale`: `/account?x` or `/fr/account?x` → `/en/account?x`, `/` → `/en`. */
export function withLocale(path: string, locale: Locale): string {
  const bare = withoutLocale(path);
  return bare === "/" || bare.startsWith("/?") || bare.startsWith("/#") ? `/${locale}${bare.slice(1)}` : `/${locale}${bare}`;
}

/** The first of `fr` / `en` an `Accept-Language` header asks for, by its weights; none: undefined. */
export function localeOfAcceptLanguage(header: string | null | undefined): Locale | undefined {
  if (!header) return undefined;
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { language: tag.trim().toLowerCase().split("-")[0], weight: q ? Number(q.slice(2)) : 1, index };
    })
    .filter((entry) => entry.weight > 0 && !Number.isNaN(entry.weight))
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  return ranked.map((entry) => entry.language).find(isLocale);
}

/**
 * The language of an unprefixed path, in the owner's order (2026-12-11): the cookie, then the
 * signed-in account's (`locale` claim of its access token), then `Accept-Language`, then `fr`.
 */
export function pickLocale(signals: { cookie?: string | null; account?: unknown; acceptLanguage?: string | null }): Locale {
  if (isLocale(signals.cookie)) return signals.cookie;
  if (isLocale(signals.account)) return signals.account;
  return localeOfAcceptLanguage(signals.acceptLanguage) ?? DEFAULT_LOCALE;
}

/**
 * The `locale` claim of an access token, read without checking its signature: it only picks a
 * language for a redirect (the API checks the token on every call), and a forged one only
 * changes the forger's own language. Anything unreadable: undefined.
 */
export function accountLocaleOfToken(token: string | undefined): Locale | undefined {
  const payload = token?.split(".")[1];
  if (!payload) return undefined;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const claims: unknown = JSON.parse(json);
    const locale = typeof claims === "object" && claims !== null ? (claims as { locale?: unknown }).locale : undefined;
    return isLocale(locale) ? locale : undefined;
  } catch {
    return undefined;
  }
}
