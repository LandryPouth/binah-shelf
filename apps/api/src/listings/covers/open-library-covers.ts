import { isbn13Of } from '../../catalog/public/index.js';
import { userAgentOf } from '../../common/open-library/open-library-identity.js';
import { imageFacts } from './image-facts.js';
import { COVER_MIN_BYTES, COVER_MIN_HEIGHT, COVER_MIN_WIDTH, CoverSource, CoverSourceUnavailable, type FoundCover } from './cover-source.js';

/** The fixed host asked, and the hosts its redirect may lead to (the Internet Archive keeps the files). */
const COVERS_HOST = 'covers.openlibrary.org';
const IMAGE_HOSTS = /^(?:covers\.openlibrary\.org|archive\.org|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.archive\.org)$/;
/** The cover id at the end of the archive path: `…/2137711-L.jpg`. */
const COVER_ID = /\/(\d{1,12})-L\.jpg$/;
/** More than any cover: the read stops there. */
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
/** One attempt (story 15-08: fetched in the background, Open Library answers in 30 to 40 s from Yaoundé). */
const DEFAULT_TIMEOUT_MS = 60_000;
/** The archive moves a file between its own servers: a few hops at most. */
const MAX_HOPS = 3;

export type OpenLibraryConfig = { contact: string | null; version: string };

/**
 * Open Library's covers by ISBN (story 15-01): `https://covers.openlibrary.org/b/isbn/<isbn13>-L.jpg?default=false`.
 * Only an ISBN-13 that passes its check digit is ever sent, and the host is fixed: no URL comes
 * from a user. Open Library answers a redirect to the file at the Internet Archive, whose path
 * ends with the cover id; the file is read (at most 5 MB) to check it is a JPEG, PNG or WebP of
 * at least 250 × 400 and 1 KB, by its own bytes. One attempt has 60 s (story 15-08, in the background; 15-01 had 8 s inside the request).
 * Identified, as Open Library asks: `BinahShelf/<version> (+<OPEN_LIBRARY_CONTACT>)`.
 */
export class OpenLibraryCovers extends CoverSource {
  readonly configured: boolean;

  constructor(
    private readonly config: OpenLibraryConfig,
    private readonly send: typeof fetch = fetch,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {
    super();
    this.configured = config.contact !== null;
  }

  async find(isbn13: string, deadline?: AbortSignal): Promise<FoundCover | null> {
    if (!/^\d{13}$/.test(isbn13) || isbn13Of(isbn13) !== isbn13) throw new Error('Not a valid ISBN-13: never sent');
    if (!this.configured) return null;
    const own = AbortSignal.timeout(this.timeoutMs);
    const signal = deadline ? AbortSignal.any([own, deadline]) : own;
    const headers = { 'user-agent': userAgentOf(this.config) };

    const first = await this.call(`https://${COVERS_HOST}/b/isbn/${isbn13}-L.jpg?default=false`, { headers, signal, redirect: 'manual' });
    if (first.status === 404) return null;
    // Open Library answers 403 past its 100 lookups per 5 minutes per IP: « try later », never « no cover ».
    if (first.status === 403 || first.status === 429) throw new CoverSourceUnavailable(`HTTP ${first.status}`);
    if (first.status < 300 || first.status >= 400) throw new CoverSourceUnavailable(`HTTP ${first.status}`);
    const imageUrl = imageLocation(first.headers.get('location'));
    if (!imageUrl) return null;
    const sourceId = COVER_ID.exec(new URL(imageUrl).pathname)![1]!;

    // Each hop is checked before it is asked: HTTPS, Open Library or the Internet Archive only.
    let url = imageUrl;
    let image: Response | null = null;
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      const res = await this.call(url, { headers, signal, redirect: 'manual' });
      if (res.status < 300 || res.status >= 400) {
        image = res;
        break;
      }
      const next = imageLocation(resolved(res.headers.get('location'), url), false);
      if (!next) return null;
      url = next;
    }
    if (!image) return null;
    if (image.status === 404 || image.status === 403) return null;
    if (!image.ok) throw new CoverSourceUnavailable(`HTTP ${image.status}`);
    if (!TYPES.has((image.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase())) return null;
    const bytes = await this.body(image);
    if (bytes === null || bytes.length < COVER_MIN_BYTES) return null;
    const facts = imageFacts(bytes);
    if (!facts || facts.width < COVER_MIN_WIDTH || facts.height < COVER_MIN_HEIGHT) return null;
    return { imageUrl, sourceId, width: facts.width, height: facts.height, bytes, type: facts.type };
  }

  private async call(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.send(url, init);
    } catch (error) {
      throw new CoverSourceUnavailable(error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network');
    }
  }

  /** The body, read as a stream and dropped as soon as it passes MAX_BYTES (null); a read cut by the deadline is unavailable. */
  private async body(res: Response): Promise<Buffer | null> {
    const length = Number(res.headers.get('content-length'));
    if (Number.isFinite(length) && length > MAX_BYTES) return null;
    if (!res.body) return Buffer.alloc(0);
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BYTES) {
          await reader.cancel().catch(() => undefined);
          return null;
        }
        chunks.push(value);
      }
    } catch {
      throw new CoverSourceUnavailable('timeout');
    }
    return Buffer.concat(chunks);
  }
}

/** A Location header made absolute against the URL that answered it. */
function resolved(location: string | null, base: string): string | null {
  if (!location) return null;
  try {
    return new URL(location, base).toString();
  } catch {
    return null;
  }
}

/**
 * The redirect's target when it is an HTTPS URL of Open Library or the Internet Archive (and,
 * with `withId`, its path ends with a cover id), else null.
 */
function imageLocation(location: string | null, withId = true): string | null {
  if (!location) return null;
  let url: URL;
  try {
    url = new URL(location);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !IMAGE_HOSTS.test(url.hostname)) return null;
  if (withId && !COVER_ID.test(url.pathname)) return null;
  return url.toString();
}
