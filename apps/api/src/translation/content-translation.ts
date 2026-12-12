import type { Localized } from '@binah/translation';
import { TranslationService } from '@binah/translation/server';
import { Injectable } from '@nestjs/common';
import { LISTING_DESCRIPTION } from './translation.config.js';

/** The languages a reader may ask for (story 12-04), as `User.locale` stores them. */
export type ReaderLocale = 'fr' | 'en';

/**
 * A text of a domain module to show a reader: what it is, its words, the language they are
 * written in (null: unknown), and whose it is (story 12-05: the budgets and the register).
 */
export type ContentEntry = { field: typeof LISTING_DESCRIPTION; text: string; sourceLang: ReaderLocale | null; author: ContentAuthor };

/** Whose text it is: a shop's (`store:<id>`), the only author so far. */
export type ContentAuthor = `store:${string}`;

/** The author key of a shop's texts. */
export function shopAuthor(storeId: string): ContentAuthor {
  return `store:${storeId}`;
}

/**
 * What other modules use to localise their read DTOs (story 12-04, through `translation/public`):
 * `localize(entries, locale)` gives each entry as the reader should see it, never throwing (a
 * failure is the original, `failed`). Only for public reads: a seller's own endpoints never use it.
 */
@Injectable()
export class ContentTranslation {
  constructor(private readonly translation: TranslationService) {}

  localize(entries: ContentEntry[], locale: ReaderLocale): Promise<Localized[]> {
    if (entries.length === 0) return Promise.resolve([]);
    return this.translation.localize(entries, locale);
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
