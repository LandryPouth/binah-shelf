import type { OpenLibraryBudget } from './open-library-budget.js';
import { type OpenDataIdentity, userAgentOf } from './open-library-identity.js';

/** The one host ever asked. */
export const OPEN_LIBRARY_HOST = 'openlibrary.org';
/** Where `/isbn/{isbn}.json` redirects: the edition's own record, on the same host, with or without `.json`. */
const EDITION_PATH = /^(\/books\/OL\d{1,12}M)(?:\.json)?$/;
/** An edition's key as Open Library writes it in the record (`/books/OL…M`). */
export const EDITION_KEY = /^\/books\/OL\d{1,12}M$/;
const DEFAULT_TIMEOUT_MS = 8_000;

/** At most this much of an answer is read (an edition list of 50 is far below). */
export const MAX_ANSWER_BYTES = 2 * 1024 * 1024;

/**
 * The JSON of `res`, read up to `max` bytes (its declared length first, then as it comes). Throws
 * when it is larger, empty or not JSON: the source could not answer, never « nothing found »
 * (story 15-05, review round 1, P3-8).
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

/** The edition path a redirect points to on Open Library's host (`/books/OL…M`), or null. */
function editionPath(location: string | null): string | null {
  let next: URL;
  try {
    next = new URL(location ?? '', `https://${OPEN_LIBRARY_HOST}/`);
  } catch {
    return null;
  }
  if (next.protocol !== 'https:' || next.hostname !== OPEN_LIBRARY_HOST) return null;
  return EDITION_PATH.exec(next.pathname)?.[1] ?? null;
}

/** Open Library could not answer (budget spent, timeout, network, 403/429/5xx, a body that is not JSON): « try later », never « none ». */
export class OpenLibraryUnavailable extends Error {}

/**
 * Open Library's records read by path (stories 15-05 and 15-07): one fixed host, `https` only, a
 * redirect never followed by `fetch` itself. Each request takes one lookup from the process's
 * Open Library budget (`'half'` for a background job, so a seller's lookups keep the rest), and is
 * identified as Open Library asks (`BinahShelf/<version> (+<OPEN_LIBRARY_CONTACT>)`). The callers
 * only ever build a path from a checked ISBN-13 or a key matching its own pattern.
 */
export class OpenLibraryReader {
  readonly configured: boolean;

  constructor(
    private readonly identity: OpenDataIdentity,
    private readonly budget: Pick<OpenLibraryBudget, 'take'>,
    private readonly send: typeof fetch = fetch,
    private readonly share: 'all' | 'half' = 'all',
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {
    this.configured = identity.contact !== null;
  }

  /**
   * The edition record of an ISBN-13 already checked: `/isbn/{isbn13}.json`, following its one HTTP
   * redirect on the same host to `/books/OL…M`, then one merged record (`/type/redirect`) to the
   * edition it was merged into; null when Open Library has none. A redirect or a merge pointing
   * elsewhere (another host, scheme or path) is refused as unavailable, never « none »: nothing is
   * stored for it (story 15-07 review, P2).
   */
  async edition(isbn13: string, deadline?: AbortSignal): Promise<unknown> {
    if (!/^97[89]\d{10}$/.test(isbn13)) throw new Error('Only a checked ISBN-13 is sent');
    const first = await this.call(`/isbn/${isbn13}.json`, deadline);
    let record: unknown;
    if (first.status < 300 || first.status >= 400) record = await this.read(first);
    else {
      const path = editionPath(first.headers.get('location'));
      if (!path) throw new OpenLibraryUnavailable('redirect refused');
      record = await this.get(`${path}.json`, deadline);
    }
    const merged = record as { type?: { key?: unknown }; location?: unknown } | null;
    if (merged?.type?.key !== '/type/redirect') return record;
    const path = editionPath(typeof merged.location === 'string' ? merged.location : null);
    if (!path) throw new OpenLibraryUnavailable('merge redirect refused');
    const target = (await this.get(`${path}.json`, deadline)) as { type?: { key?: unknown } } | null;
    // Only one merge is followed.
    return target?.type?.key === '/type/redirect' ? null : target;
  }

  /** The JSON at `path` on Open Library's host (a 404 is null); a redirect is not followed (null). */
  async get(path: string, deadline?: AbortSignal): Promise<unknown> {
    const res = await this.call(path, deadline);
    if (res.status >= 300 && res.status < 400) return null;
    return this.read(res);
  }

  private async read(res: Response): Promise<unknown> {
    if (res.status === 404) return null;
    // 403 past its 100 lookups per 5 minutes per IP, 429, 5xx: « try later ».
    if (!res.ok) throw new OpenLibraryUnavailable(`HTTP ${res.status}`);
    try {
      return await jsonOf(res);
    } catch {
      throw new OpenLibraryUnavailable('body');
    }
  }

  private async call(path: string, deadline?: AbortSignal): Promise<Response> {
    if (!path.startsWith('/') || path.startsWith('//')) throw new Error('A path on Open Library\'s host only');
    if (!this.budget.take(Date.now(), this.share)) throw new OpenLibraryUnavailable('budget');
    const own = AbortSignal.timeout(this.timeoutMs);
    const signal = deadline ? AbortSignal.any([own, deadline]) : own;
    try {
      return await this.send(`https://${OPEN_LIBRARY_HOST}${path}`, {
        headers: { 'user-agent': userAgentOf(this.identity), accept: 'application/json' },
        signal,
        redirect: 'manual',
      });
    } catch {
      throw new OpenLibraryUnavailable('network');
    }
  }
}
