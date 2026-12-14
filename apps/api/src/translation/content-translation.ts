import type { Localized } from '@binah/translation';
import { TranslationService } from '@binah/translation/server';
import { Injectable } from '@nestjs/common';
import type { ContentField } from './translation.config.js';

/** The languages a reader may ask for (story 12-04), as `User.locale` stores them. */
export type ReaderLocale = 'fr' | 'en';

/**
 * A text of a domain module to show a reader: what it is, its words, the language they are
 * written in (null: unknown), and whose it is (story 12-05: the budgets and the register).
 */
export type ContentEntry = { field: ContentField; text: string; sourceLang: ReaderLocale | null; author: ContentAuthor };

/**
 * Whose text it is: a shop's (`store:<id>`: its copies' descriptions, its own texts), or nobody's
 * in particular (`unknown`): a book's summary is shared by every shop selling the book, so it
 * counts against the app budget only (story 12-06, review 1; the register's CHECK allows both).
 */
export type ContentAuthor = `store:${string}` | 'unknown';

/** The author key of a shop's texts. */
export function shopAuthor(storeId: string): ContentAuthor {
  return `store:${storeId}`;
}

/** The author key of a text no shop owns (a book's summary): the app budget only. */
export const NO_AUTHOR: ContentAuthor = 'unknown';

/**
 * What other modules use to localise their read DTOs (story 12-04, through `translation/public`):
 * `localize(entries, locale)` gives each entry as the reader should see it, never throwing (a
 * failure is the original, `failed`). Only for public reads: a seller's own endpoints never use it.
 * `cacheOnly` (story 12-06, lists): what the memory holds, else the original; never the provider.
 */
@Injectable()
export class ContentTranslation {
  constructor(private readonly translation: TranslationService) {}

  localize(entries: ContentEntry[], locale: ReaderLocale, options: { cacheOnly?: boolean } = {}): Promise<Localized[]> {
    if (entries.length === 0) return Promise.resolve([]);
    return this.translation.localize(entries, locale, options);
  }
}

/**
 * The reader's language from the `Accept-Language` the web sends (the page's, `fr` or `en`): the
 * site language weighed highest, `en-GB` read as `en`; anything else, or nothing, is French.
 */
export function readerLocale(header: string | string[] | undefined): ReaderLocale {
  const value = Array.isArray(header) ? header.join(',') : (header ?? '');
  const ranked = value
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      return { language: tag.trim().toLowerCase().split('-')[0] ?? '', weight: q ? Number(q.slice(2)) : 1, index };
    })
    .filter((entry) => entry.weight > 0 && !Number.isNaN(entry.weight))
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  const found = ranked.find((entry) => entry.language === 'fr' || entry.language === 'en');
  return (found?.language as ReaderLocale | undefined) ?? 'fr';
}
