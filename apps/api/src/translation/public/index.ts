/**
 * What other API modules may use from `translation` (epic 12, boundaries approved 11/12/2026):
 * `ContentTranslationModule` to import, `ContentTranslation.localize` for a public read's texts
 * (each with its author, `shopAuthor`), `readerLocale` for the reader's language, the DTO of a
 * localised field; for `admin` (story 12-05), `TranslationDesk` (the overview and the switch)
 * and its DTOs. Everything else is internal; the translation tables are written by this module only.
 */
export { ContentTranslation, NO_AUTHOR, readerLocale, shopAuthor, type ContentAuthor, type ContentEntry, type ReaderLocale } from '../content-translation.js';
export { TranslationDesk, TOP_AUTHORS, type AuthorUsage, type TranslationOverview } from '../translation-desk.js';
export { TRANSLATION_SWITCH_ID, TRANSLATION_SWITCHED } from '../translation-switch.service.js';
export { ContentTranslationModule } from '../translation.module.js';
export { LocalizedDto } from '../localized.dto.js';
export { BOOK_SUMMARY, LISTING_DESCRIPTION, STORE_ABOUT, STORE_TAGLINE } from '../translation.config.js';
