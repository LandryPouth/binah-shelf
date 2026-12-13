import type { OpenLibraryBudget } from '../../common/open-library/open-library-budget.js';
import { type OpenDataIdentity, userAgentOf } from '../../common/open-library/open-library-identity.js';
import { isbn13Of } from '../isbn.js';
import { openLibrarySureLinks, WORK_EDITIONS_MAX, type OpenLibraryEdition, type SureLink } from './sure-links.js';
import { jsonOf, TitleLinkSource } from './title-link-source.js';

const HOST = 'openlibrary.org';
/** Where `/isbn/{isbn}.json` redirects: the edition's own record, on the same host. */
const EDITION_PATH = /^\/books\/OL\d{1,12}M\.json$/;
const WORK_KEY = /^\/works\/OL\d{1,12}W$/;
const DEFAULT_TIMEOUT_MS = 8_000;

/** Open Library could not answer: « unknown, try later », never « no link ». */
class Unavailable extends Error {}

/**
 * Open Library's edition data by ISBN (story 15-05): the edition (`/isbn/{isbn13}.json`, which
 * redirects to `/books/OL…M.json`), then the editions of its work (`/works/OL…W/editions.json`,
 * at most 50). Fixed host, only a valid ISBN-13 sent. Each request takes one lookup from the
 * process's Open Library budget, shared with the covers (story 15-01): past it, `UNKNOWN`.
 * Identified as Open Library asks (`BinahShelf/<version> (+<OPEN_LIBRARY_CONTACT>)`).
 */
export class OpenLibraryTitleLinks extends TitleLinkSource {
  readonly name = 'OPEN_LIBRARY' as const;
  readonly configured: boolean;

  constructor(
    private readonly identity: OpenDataIdentity,
    private readonly budget: Pick<OpenLibraryBudget, 'take'>,
    private readonly send: typeof fetch = fetch,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {
    super();
    this.configured = identity.contact !== null;
  }

  async linksFor(isbn13: string, bookLanguage: string | null, deadline?: AbortSignal): Promise<SureLink[] | 'UNKNOWN'> {
    if (!/^\d{13}$/.test(isbn13) || isbn13Of(isbn13) !== isbn13) throw new Error('Not a valid ISBN-13: never sent');
    if (!this.configured) return [];
    try {
      const own = (await this.edition(isbn13, deadline)) as OpenLibraryEdition | null;
      if (!own || typeof own !== 'object') return [];
      const works = Array.isArray(own.works) ? own.works : [];
      const work = (works[0] as { key?: unknown } | undefined)?.key;
      if (typeof work !== 'string' || !WORK_KEY.test(work)) return [];
      const list = (await this.get(`https://${HOST}${work}/editions.json?limit=${WORK_EDITIONS_MAX}`, deadline)) as { entries?: unknown } | null;
      const entries = list && Array.isArray(list.entries) ? (list.entries as OpenLibraryEdition[]) : [];
      return openLibrarySureLinks(own, entries, bookLanguage);
    } catch (error) {
      if (error instanceof Unavailable) return 'UNKNOWN';
      throw error;
    }
  }

  /** The edition record of `isbn13`, following its one redirect on the same host; null when Open Library has none. */
  private async edition(isbn13: string, deadline?: AbortSignal): Promise<unknown> {
    const first = await this.call(`https://${HOST}/isbn/${isbn13}.json`, deadline);
    if (first.status < 300 || first.status >= 400) return this.read(first);
    const location = first.headers.get('location');
    let next: URL;
    try {
      next = new URL(location ?? '', `https://${HOST}/`);
    } catch {
      return null;
    }
    if (next.protocol !== 'https:' || next.hostname !== HOST || !EDITION_PATH.test(next.pathname)) return null;
    return this.get(`https://${HOST}${next.pathname}`, deadline);
  }

  private async get(url: string, deadline?: AbortSignal): Promise<unknown> {
    return this.read(await this.call(url, deadline));
  }

  private async read(res: Response): Promise<unknown> {
    if (res.status === 404) return null;
    // 403 past its 100 lookups per 5 minutes per IP, 429, 5xx: « try later ».
    if (!res.ok) throw new Unavailable(`HTTP ${res.status}`);
    try {
      return await jsonOf(res);
    } catch {
      throw new Unavailable('body');
    }
  }

  private async call(url: string, deadline?: AbortSignal): Promise<Response> {
    if (!this.budget.take()) throw new Unavailable('budget');
    const own = AbortSignal.timeout(this.timeoutMs);
    const signal = deadline ? AbortSignal.any([own, deadline]) : own;
    try {
      return await this.send(url, { headers: { 'user-agent': userAgentOf(this.identity), accept: 'application/json' }, signal, redirect: 'manual' });
    } catch {
      throw new Unavailable('network');
    }
  }
}
