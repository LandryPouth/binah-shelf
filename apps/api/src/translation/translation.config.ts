import type { TranslationProvider } from '@binah/translation';
import { DeepLProvider, FakeTranslationProvider, type TranslationPolicy } from '@binah/translation/server';
import { isDevelopmentLike } from '../common/mail/dev-mail-sender.js';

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
