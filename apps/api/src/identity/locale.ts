/** The languages of the site (story 12-01), as `User.locale` stores them. */
export const LOCALES = ['fr', 'en'] as const;
export type UserLocale = (typeof LOCALES)[number];

/** The claim of the access token that carries the account's language, read by the web's proxy. */
export const LOCALE_CLAIM = 'locale';

/**
 * The language of a sign-up that names none (an API client other than the web, which sends the
 * page's `locale` in the body): the first tag of `Accept-Language` decides (`en-GB` → `en`);
 * anything else, or nothing, is French.
 */
export function localeOfAcceptLanguage(header: string | undefined): UserLocale {
  const first = header?.split(',')[0]?.split(';')[0]?.trim().toLowerCase() ?? '';
  const language = first.split('-')[0];
  return (LOCALES as readonly string[]).includes(language ?? '') ? (language as UserLocale) : 'fr';
}
