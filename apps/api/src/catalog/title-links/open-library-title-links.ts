import type { OpenLibraryBudget } from '../../common/open-library/open-library-budget.js';
import { OpenLibraryReader, OpenLibraryUnavailable } from '../../common/open-library/open-library-editions.js';
import type { OpenDataIdentity } from '../../common/open-library/open-library-identity.js';
import { isbn13Of } from '../isbn.js';
import { type BookKeys, openLibrarySureLinks, WORK_EDITIONS_MAX, type OpenLibraryEdition, type SureLink } from './sure-links.js';
import { InvalidIsbn, TitleLinkSource } from './title-link-source.js';

const WORK_KEY = /^\/works\/OL\d{1,12}W$/;
const DEFAULT_TIMEOUT_MS = 8_000;

/**
 * Open Library's edition data by ISBN (story 15-05): the edition (`/isbn/{isbn13}.json`, which
 * redirects to `/books/OL…M.json`), then the editions of its work (`/works/OL…W/editions.json`,
 * at most 50). Read through `OpenLibraryReader` (fixed host, only a valid ISBN-13 sent, one budget
 * lookup per request), shared with the facts of story 15-07. A background job: it takes half the
 * process's budget at most, so the sellers' lookups keep the rest (review round 1, P2-1).
 */
export class OpenLibraryTitleLinks extends TitleLinkSource {
  readonly name = 'OPEN_LIBRARY' as const;
  readonly configured: boolean;
  private readonly reader: OpenLibraryReader;

  constructor(identity: OpenDataIdentity, budget: Pick<OpenLibraryBudget, 'take'>, send: typeof fetch = fetch, timeoutMs = DEFAULT_TIMEOUT_MS) {
    super();
    this.reader = new OpenLibraryReader(identity, budget, send, 'half', timeoutMs);
    this.configured = this.reader.configured;
  }

  async linksFor(isbn13: string, book: BookKeys, deadline?: AbortSignal): Promise<SureLink[] | 'UNKNOWN'> {
    if (!/^\d{13}$/.test(isbn13) || isbn13Of(isbn13) !== isbn13) throw new InvalidIsbn();
    if (!this.configured) return [];
    try {
      const own = (await this.reader.edition(isbn13, deadline)) as OpenLibraryEdition | null;
      if (!own || typeof own !== 'object') return [];
      const works = Array.isArray(own.works) ? own.works : [];
      // An omnibus (several works) would borrow another work's translations (review round 1, P3-6).
      if (works.length !== 1) return [];
      const work = (works[0] as { key?: unknown } | undefined)?.key;
      if (typeof work !== 'string' || !WORK_KEY.test(work)) return [];
      const list = (await this.reader.get(`${work}/editions.json?limit=${WORK_EDITIONS_MAX}`, deadline)) as { entries?: unknown } | null;
      const entries = list && Array.isArray(list.entries) ? (list.entries as OpenLibraryEdition[]) : [];
      return openLibrarySureLinks(own, entries, book);
    } catch (error) {
      if (error instanceof OpenLibraryUnavailable) return 'UNKNOWN';
      throw error;
    }
  }
}

