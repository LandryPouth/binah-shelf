/** The languages of the site (story 12-01), as `User.locale` stores them. */
export const LOCALES = ['fr', 'en'] as const;
export type UserLocale = (typeof LOCALES)[number];

/** The claim of the access token that carries the account's language, read by the web's proxy. */
export const LOCALE_CLAIM = 'locale';

/**
 * The language of a sign-up that names none (an API client other than the web, which sends the
 * page's `locale` in the body): the site language `Accept-Language` weighs highest (`q=`, ties in
 * the header's order; `en-GB` → `en`), as the web's proxy reads it; anything else, or nothing, is
 * French.
 */
export function localeOfAcceptLanguage(header: string | undefined): UserLocale {
  const ranked = (header ?? '')
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      const q = params.map((param) => param.trim()).find((param) => param.startsWith('q='));
      return { language: tag.trim().toLowerCase().split('-')[0] ?? '', weight: q ? Number(q.slice(2)) : 1, index };
    })
    .filter((entry) => entry.weight > 0 && !Number.isNaN(entry.weight))
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  const found = ranked.find((entry) => (LOCALES as readonly string[]).includes(entry.language));
  return found ? (found.language as UserLocale) : 'fr';
}

/**
 * The site language a path of the web names (`/en/account` → `en`, `/fr` → `fr`), or undefined for
 * a path without one (story 12-02, review round 2): the page a social sign-in started from.
 */
export function localeOfPath(path: string | undefined): UserLocale | undefined {
  const match = /^\/(fr|en)(?:[/?#]|$)/.exec(path ?? '');
  return match ? (match[1] as UserLocale) : undefined;
}
