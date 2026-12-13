import { type OpenDataIdentity, userAgentOf } from '../../common/open-library/open-library-identity.js';
import { isbn13Of } from '../isbn.js';
import { type BookKeys, isbnHyphenations, type SureLink, wikidataSureLinks, type WikidataRow } from './sure-links.js';
import { InvalidIsbn, jsonOf, TitleLinkSource } from './title-link-source.js';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const DEFAULT_TIMEOUT_MS = 10_000;
/** Wikidata asks bots for at most one request a second. */
export const WIKIDATA_MIN_INTERVAL_MS = 1_000;
/** More rows than 50 editions with a few labels each: the rule reads at most 50 items. */
const ROWS_MAX = 500;

/**
 * The query: the edition item(s) of the ISBN (P212, in each of its hyphenations), its title (P1476,
 * to check it is the book), its work (P629),
 * the work's other editions (P747), each one's language as an ISO 639-1 code (P407 → P218) and its
 * title (P1476). The ISBN's forms are digits and hyphens only: nothing typed by a user reaches it.
 */
export function titleLinksQuery(isbn13: string): string {
  const values = isbnHyphenations(isbn13).map((form) => `"${form}"`).join(' ');
  return `SELECT ?ed ?work ?edLang ?edTitle ?other ?lang ?title WHERE {
  VALUES ?isbn { ${values} }
  ?ed wdt:P212 ?isbn ; wdt:P629 ?work .
  OPTIONAL { ?ed wdt:P407/wdt:P218 ?edLang }
  OPTIONAL { ?ed wdt:P1476 ?edTitle }
  OPTIONAL {
    ?work wdt:P747 ?other . FILTER(?other != ?ed)
    OPTIONAL { ?other wdt:P407/wdt:P218 ?lang }
    OPTIONAL { ?other wdt:P1476 ?title }
  }
} LIMIT ${ROWS_MAX}`;
}

/**
 * Wikidata by ISBN-13 (story 15-05), through its query service: one request per edition, at most
 * one a second for the process, same User-Agent as Open Library. CC0 data. A timeout, a network
 * error, 429 or a server error: `UNKNOWN`.
 */
export class WikidataTitleLinks extends TitleLinkSource {
  readonly name = 'WIKIDATA' as const;
  readonly configured: boolean;
  private lastAt = 0;

  constructor(
    private readonly identity: OpenDataIdentity,
    private readonly send: typeof fetch = fetch,
    private readonly minIntervalMs = WIKIDATA_MIN_INTERVAL_MS,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {
    super();
    this.configured = identity.contact !== null;
  }

  async linksFor(isbn13: string, book: BookKeys, deadline?: AbortSignal): Promise<SureLink[] | 'UNKNOWN'> {
    if (!/^\d{13}$/.test(isbn13) || isbn13Of(isbn13) !== isbn13) throw new InvalidIsbn();
    if (!this.configured) return [];
    const wait = this.lastAt + this.minIntervalMs - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    this.lastAt = Date.now();
    const own = AbortSignal.timeout(this.timeoutMs);
    const signal = deadline ? AbortSignal.any([own, deadline]) : own;
    let res: Response;
    try {
      res = await this.send(`${ENDPOINT}?${new URLSearchParams({ query: titleLinksQuery(isbn13), format: 'json' })}`, {
        headers: { 'user-agent': userAgentOf(this.identity), accept: 'application/sparql-results+json' },
        signal,
        redirect: 'error',
      });
    } catch {
      return 'UNKNOWN';
    }
    if (!res.ok) return 'UNKNOWN';
    let body: { results?: { bindings?: unknown } } | null;
    try {
      body = (await jsonOf(res)) as typeof body;
    } catch {
      return 'UNKNOWN';
    }
    const rows = body?.results && Array.isArray(body.results.bindings) ? (body.results.bindings as WikidataRow[]) : null;
    return rows ? wikidataSureLinks(rows, book) : 'UNKNOWN';
  }
}
