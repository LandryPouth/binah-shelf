import type { OpenLibraryBudget } from '../../common/open-library/open-library-budget.js';
import { EDITION_KEY, OpenLibraryReader, OpenLibraryUnavailable } from '../../common/open-library/open-library-editions.js';
import type { OpenDataIdentity } from '../../common/open-library/open-library-identity.js';
import { checkPlainText } from '../../common/text-guard/text-guard.js';
import { isbn13Of } from '../isbn.js';
import { openLibraryLanguage, publishedTitle } from '../title-links/sure-links.js';
import type { Allowance } from './account-allowance.js';
import { AccountShareSpent, type BookFacts, BookFactsSource, BookFactsUnavailable, type FoundFacts } from './book-facts-source.js';

/** An author's key as Open Library writes it; anything else is never fetched. */
const AUTHOR_KEY = /^\/authors\/OL\d{1,12}A$/;
/** At most this many authors are asked and joined (`Book.author` is one text). */
export const AUTHORS_MAX = 3;
const TEXT_MAX = 200;
const YEAR_MIN = 1450;
const PAGES_MAX = 10_000;

/** A short text as given: trimmed, one line, at most 200 characters; null otherwise. */
const shortText = (raw: unknown): string | null => publishedTitle(raw);

/**
 * Open Library is edited like a wiki: a source text holding contact details (phone, link, email,
 * HTML) is refused as a seller's would be (story 14-02's guard), so it never reaches a public
 * book page through the lock (story 15-07 review, P1). The text itself is kept as given.
 */
const clean = (text: string | null): text is string => text !== null && checkPlainText(text, { max: Number.MAX_SAFE_INTEGER }).ok;

/** The first plausible year of `publish_date` (« Dec 04, 2018 », « 2018 », « c1998 »): 1450 to next year. */
function yearOf(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const match = /(?<!\d)(1[4-9]\d\d|20\d\d)(?!\d)/.exec(raw);
  const year = match ? Number(match[1]) : Number.NaN;
  return year >= YEAR_MIN && year <= new Date().getFullYear() + 1 ? year : null;
}

const pagesOf = (raw: unknown): number | null => (Number.isInteger(raw) && (raw as number) >= 1 && (raw as number) <= PAGES_MAX ? (raw as number) : null);

/**
 * A book's facts at Open Library by ISBN-13 (story 15-07): the edition (`/isbn/{isbn13}.json`, its
 * one redirect to `/books/OL…M` on the same host), then at most 3 of its authors (`/authors/OL…A.json`).
 * Through `OpenLibraryReader`: fixed host, one budget lookup per request (a seller waits: the full
 * share), identified. The title is kept exactly as given; MARC languages become ISO 639-1.
 */
export class OpenLibraryFacts extends BookFactsSource {
  readonly configured: boolean;

  constructor(
    private readonly identity: OpenDataIdentity,
    private readonly budget: Pick<OpenLibraryBudget, 'take'>,
    private readonly send: typeof fetch = fetch,
  ) {
    super();
    this.configured = identity.contact !== null;
  }

  async find(isbn13: string, deadline?: AbortSignal, allowance?: Allowance): Promise<FoundFacts | null> {
    if (!/^\d{13}$/.test(isbn13) || isbn13Of(isbn13) !== isbn13) throw new Error('Not a valid ISBN-13: never sent');
    if (!this.configured) throw new BookFactsUnavailable('not configured');
    // Each request takes from the account's share first, then from the process's budget (review P1).
    let shareSpent = false;
    const budget = allowance
      ? {
          take: (now?: number, share?: 'all' | 'half') => {
            if (!allowance.take(now)) {
              shareSpent = true;
              return false;
            }
            return this.budget.take(now, share);
          },
        }
      : this.budget;
    const reader = new OpenLibraryReader(this.identity, budget, this.send, 'all');
    try {
      const record = (await reader.edition(isbn13, deadline)) as Record<string, unknown> | null;
      if (!record || typeof record !== 'object') return null;
      const key = typeof record.key === 'string' && EDITION_KEY.test(record.key) ? record.key : null;
      const title = publishedTitle(record.title);
      // A title or an author with contact details: nothing found, the seller types the sheet.
      if (!key || !clean(title)) return null;
      const author = await this.authors(reader, record.authors, deadline);
      if (!author) return null;
      const publisher = Array.isArray(record.publishers) ? shortText(record.publishers[0]) : null;
      const facts: BookFacts & { title: string; author: string } = {
        title,
        author,
        // A publisher with contact details is dropped: left editable for the seller.
        publisher: clean(publisher) ? publisher : null,
        publishedYear: yearOf(record.publish_date),
        pages: pagesOf(record.number_of_pages),
        language: openLibraryLanguage(record.languages),
      };
      return { facts, sourceId: key };
    } catch (error) {
      if (error instanceof OpenLibraryUnavailable) throw shareSpent ? new AccountShareSpent(error.message) : new BookFactsUnavailable(error.message);
      throw error;
    }
  }

  /** The names of the edition's first 3 well-formed author keys, joined « A, B », within 200 characters; null when none has a name or one holds contact details. */
  private async authors(reader: OpenLibraryReader, raw: unknown, deadline?: AbortSignal): Promise<string | null> {
    const keys = (Array.isArray(raw) ? raw : [])
      .map((entry) => (entry as { key?: unknown } | null)?.key)
      .filter((key): key is string => typeof key === 'string' && AUTHOR_KEY.test(key))
      .slice(0, AUTHORS_MAX);
    const names: string[] = [];
    for (const key of keys) {
      const author = (await reader.get(`${key}.json`, deadline)) as { name?: unknown } | null;
      const name = shortText(author?.name);
      if (name && !clean(name)) return null;
      if (name && [...names, name].join(', ').length <= TEXT_MAX) names.push(name);
    }
    return names.length ? names.join(', ') : null;
  }
}
