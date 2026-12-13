import type { BookKeys, SureLink } from './sure-links.js';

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
   * The sure links of the edition of `isbn13` for `book` (`sure-links.ts`), [] when the source has
   * none or the edition is not this book, or `UNKNOWN` when it could not answer (budget spent,
   * timeout, network, server error, a body that is not the answer): looked up again later. Throws
   * `InvalidIsbn` for an ISBN that is not a valid ISBN-13.
   */
  abstract linksFor(isbn13: string, book: BookKeys, deadline?: AbortSignal): Promise<SureLink[] | 'UNKNOWN'>;
}

/** An ISBN of the catalogue whose check digit is wrong: never sent, nothing to find. */
export class InvalidIsbn extends Error {
  constructor() {
    super('Not a valid ISBN-13: never sent');
    this.name = 'InvalidIsbn';
  }
}

/** The sources the job asks, in order: the first to write a title keeps it (Open Library, then Wikidata). */
export const TITLE_LINK_SOURCES = Symbol('TITLE_LINK_SOURCES');

/** A test's `fetch`: no request ever leaves (a test that needs answers gives the adapters a played one). */
export const noNetwork: typeof fetch = () => Promise.reject(new Error('No network to the open sources in tests: give the adapters a played fetch'));

/** At most this much of an answer is read (an edition list of 50 is far below). */
export const MAX_ANSWER_BYTES = 2 * 1024 * 1024;

/**
 * The JSON of `res`, read up to `MAX_ANSWER_BYTES` bytes (its declared length first, then as it
 * comes). Throws when it is larger, empty or not JSON: the source could not answer (`UNKNOWN`),
 * never « no link » (review round 1, P3-8).
 */
export async function jsonOf(res: Response, max = MAX_ANSWER_BYTES): Promise<unknown> {
  const declared = Number(res.headers.get('content-length') ?? Number.NaN);
  if (declared > max) {
    await res.body?.cancel();
    throw new Error('Answer too large');
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error('No answer');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new Error('Answer too large');
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
