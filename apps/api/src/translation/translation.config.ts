import type { TranslationProvider } from '@binah/translation';
import { DeepLProvider, FakeTranslationProvider, type TranslationPolicy } from '@binah/translation/server';
import { isDevelopmentLike } from '../common/mail/dev-mail-sender.js';
import { checkPlainText } from '../common/text-guard/text-guard.js';

/** The field names the policy knows: a copy's description (story 12-04), a shop's tagline and « À propos », a book's summary (story 12-06). */
export const LISTING_DESCRIPTION = 'listing.description';
export const STORE_TAGLINE = 'store.tagline';
export const STORE_ABOUT = 'store.about';
export const BOOK_SUMMARY = 'book.summary';

/** A field the translator may touch. */
export type ContentField = typeof LISTING_DESCRIPTION | typeof STORE_TAGLINE | typeof STORE_ABOUT | typeof BOOK_SUMMARY;

/**
 * What the API lets the translator touch: a copy's description (story 12-04), a shop's tagline
 * and « À propos » and a book's summary (story 12-06), into French or English, 4 s at most.
 * Never a name, a title, an address or a price.
 */
export const TRANSLATION_POLICY: TranslationPolicy = {
  locales: ['fr', 'en'],
  fields: [LISTING_DESCRIPTION, STORE_TAGLINE, STORE_ABOUT, BOOK_SUMMARY],
  timeoutMs: 4_000,
};

/**
 * The translator of this environment (story 12-04), « simulated until configured » like the
 * WhatsApp sender: `TRANSLATION_PROVIDER=fake` → the deterministic fake, in development and tests
 * only (production refuses to start); `TRANSLATION_PROVIDER=deepl` → DeepL; else, in production
 * only, `DEEPL_API_KEY` set → DeepL; else none (null: every text shows as written, `not-configured`).
 * Outside production a key alone never reaches DeepL: a local `.env` holding one spends no quota.
 * An unknown `TRANSLATION_PROVIDER` is a typo, refused. Errors name variables, never values.
 */
export function createTranslationProvider(env: NodeJS.ProcessEnv = process.env): TranslationProvider | null {
  const chosen = env.TRANSLATION_PROVIDER?.trim().toLowerCase() ?? '';
  const key = env.DEEPL_API_KEY?.trim() ?? '';
  if (chosen === 'fake') {
    if (!isDevelopmentLike(env)) throw new Error('TRANSLATION_PROVIDER=fake is for development and tests only: unset it in production');
    return new FakeTranslationProvider();
  }
  if (chosen === 'deepl') {
    if (!key) throw new Error('TRANSLATION_PROVIDER=deepl needs DEEPL_API_KEY in the API environment');
    return new DeepLProvider({ authKey: key, timeoutMs: TRANSLATION_POLICY.timeoutMs });
  }
  if (chosen !== '') throw new Error('TRANSLATION_PROVIDER must be fake, deepl or empty');
  return key && !isDevelopmentLike(env) ? new DeepLProvider({ authKey: key, timeoutMs: TRANSLATION_POLICY.timeoutMs }) : null;
}

/** What a day and a month of machine translation may cost (story 12-05, R5), in billed characters. */
export type TranslationBudget = {
  appDailyCharacters: number;
  /** One shop's texts, a day. */
  authorDailyCharacters: number;
  /** Shown on /admin/translation against the month's billed characters (DeepL Free: 500 000). */
  monthlyCharacters: number;
};

/** A positive whole number from `name`, or `fallback` when unset. */
function positiveWhole(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  if (!/^\d+$/.test(raw) || Number(raw) <= 0) throw new Error(`${name} must be a positive whole number`);
  return Number(raw);
}

/**
 * The ceilings of this environment (story 12-05, R5): `TRANSLATION_DAILY_CHARACTERS` (the app,
 * default 200 000), `TRANSLATION_SHOP_DAILY_CHARACTERS` (one shop, default 20 000),
 * `TRANSLATION_MONTHLY_CHARACTERS` (shown to the owner, default 500 000, DeepL Free's month).
 * Errors name variables, never values.
 */
export function translationBudget(env: NodeJS.ProcessEnv = process.env): TranslationBudget {
  const appDailyCharacters = positiveWhole(env, 'TRANSLATION_DAILY_CHARACTERS', 200_000);
  const authorDailyCharacters = positiveWhole(env, 'TRANSLATION_SHOP_DAILY_CHARACTERS', 20_000);
  const monthlyCharacters = positiveWhole(env, 'TRANSLATION_MONTHLY_CHARACTERS', 500_000);
  if (authorDailyCharacters > appDailyCharacters) throw new Error('TRANSLATION_SHOP_DAILY_CHARACTERS must be at most TRANSLATION_DAILY_CHARACTERS');
  return { appDailyCharacters, authorDailyCharacters, monthlyCharacters };
}

/**
 * The contact screen of the translator (review round 2 of 12-05): true when a text holds a phone,
 * an email, a link or markup in any form the anti-contact guard of story 14-02 knows (spaced,
 * worded, in other digits…). Such a text is never sent to the provider, masked or not: `skipped`.
 * Length is not its concern (`tooLong` never flags).
 */
export function screenContact(text: string): boolean {
  const result = checkPlainText(text, { max: Number.MAX_SAFE_INTEGER, multiline: true });
  return !result.ok;
}
