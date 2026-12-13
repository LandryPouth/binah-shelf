import type { SureLink } from './sure-links.js';

/**
 * Where an edition's titles in other languages are looked up by ISBN-13 (story 15-05): a port, so
 * no test reaches the network. Adapters: `OpenLibraryTitleLinks`, `WikidataTitleLinks`; the e2e
 * tests give them a played `fetch`.
 */
export abstract class TitleLinkSource {
  abstract readonly name: SureLink['source'];
  /** Whether it may be asked at all (`OPEN_LIBRARY_CONTACT` set); false: never called. */
  abstract readonly configured: boolean;
  /**
   * The sure links of the edition of `isbn13` for a book in `bookLanguage` (`sure-links.ts`), [] when
   * the source has none, or `UNKNOWN` when it could not answer (budget spent, timeout, network,
   * server error): looked up again at the next run. Throws for an ISBN that is not a valid ISBN-13.
   */
  abstract linksFor(isbn13: string, bookLanguage: string | null, deadline?: AbortSignal): Promise<SureLink[] | 'UNKNOWN'>;
}

/** The sources the job asks, in order: the first to write a title keeps it (Open Library, then Wikidata). */
export const TITLE_LINK_SOURCES = Symbol('TITLE_LINK_SOURCES');

/** A test's `fetch`: no request ever leaves (a test that needs answers gives the adapters a played one). */
export const noNetwork: typeof fetch = () => Promise.reject(new Error('No network to the open sources in tests: give the adapters a played fetch'));

/** At most this much of an answer is read (an edition list of 50 is far below). */
export const MAX_ANSWER_BYTES = 2 * 1024 * 1024;

/** The JSON of `res`, or null when it is too large or not JSON. */
export async function jsonOf(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text.length > MAX_ANSWER_BYTES) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
