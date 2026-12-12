/**
 * What other API modules may use from `translation` (epic 12, boundaries approved 11/12/2026):
 * `ContentTranslationModule` to import, `ContentTranslation.localize` for a public read's texts,
 * `readerLocale` for the reader's language, and the DTO of a localised field. Everything else is
 * internal; the translation tables are written by this module only.
 */
export { ContentTranslation, readerLocale, type ContentEntry, type ReaderLocale } from '../content-translation.js';
export { ContentTranslationModule } from '../translation.module.js';
export { LocalizedDto } from '../localized.dto.js';
export { BOOK_SUMMARY, LISTING_DESCRIPTION, STORE_ABOUT, STORE_TAGLINE } from '../translation.config.js';
