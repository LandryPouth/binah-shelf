import { jpeg, png } from '../../../test/fixtures/cover-images.js';
import { CoverSourceUnavailable } from './cover-source.js';
import { OpenLibraryCovers } from './open-library-covers.js';

const ISBN = '9782266261548';
const ARCHIVE = 'https://archive.org/download/olcovers213/olcovers213-L.zip/2137711-L.jpg';

type Call = { url: string; init: RequestInit };

/** A fake `fetch`: the redirect of covers.openlibrary.org, then the image at archive.org. */
function fakeFetch(image: () => Response, first?: () => Response) {
  const calls: Call[] = [];
  const send = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.startsWith('https://covers.openlibrary.org/')) return first ? first() : new Response(null, { status: 302, headers: { location: ARCHIVE } });
    const res = image();
    Object.defineProperty(res, 'url', { value: url });
    return res;
  }) as typeof fetch;
  return { send, calls };
}

const imageResponse = (body: Buffer, type = 'image/jpeg', status = 200) => () => new Response(new Uint8Array(body), { status, headers: { 'content-type': type } });

const covers = (send: typeof fetch, contact: string | null = 'contact@example.test', timeoutMs = 8000) => new OpenLibraryCovers({ contact, version: '1.2.3' }, send, timeoutMs);

describe('OpenLibraryCovers', () => {
  it('finds a 600×900 JPEG: its archive URL, Open Library cover id and size, asked with the identified User-Agent', async () => {
    const { send, calls } = fakeFetch(imageResponse(jpeg(600, 900)));
    await expect(covers(send).find(ISBN)).resolves.toEqual({ imageUrl: ARCHIVE, sourceId: '2137711', width: 600, height: 900 });
    expect(calls[0]!.url).toBe(`https://covers.openlibrary.org/b/isbn/${ISBN}-L.jpg?default=false`);
    expect(calls[0]!.init.redirect).toBe('manual');
    expect(new Headers(calls[0]!.init.headers).get('user-agent')).toBe('BinahShelf/1.2.3 (+contact@example.test)');
    expect(new Headers(calls[1]!.init.headers).get('user-agent')).toBe('BinahShelf/1.2.3 (+contact@example.test)');
    expect(calls[1]!.url).toBe(ARCHIVE);
  });

  it('answers null for no cover: 404, 403, a small image, a short body, another type', async () => {
    const none = [
      fakeFetch(imageResponse(jpeg(600, 900)), () => new Response(null, { status: 404 })),
      fakeFetch(imageResponse(jpeg(600, 900)), () => new Response(null, { status: 403 })),
      fakeFetch(imageResponse(Buffer.alloc(0), 'image/jpeg', 404)),
      fakeFetch(imageResponse(jpeg(128, 212))),
      fakeFetch(imageResponse(jpeg(249, 900))),
      fakeFetch(imageResponse(jpeg(600, 399))),
      fakeFetch(imageResponse(jpeg(600, 900, 600))),
      fakeFetch(imageResponse(Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(4000)]), 'image/gif')),
      // HTML served as an image: the bytes decide.
      fakeFetch(imageResponse(Buffer.concat([Buffer.from('<html>'), Buffer.alloc(4000)]), 'image/jpeg')),
    ];
    for (const { send } of none) await expect(covers(send).find(ISBN)).resolves.toBeNull();
  });

  it('reads the type from the bytes: a PNG served as a JPEG is a PNG', async () => {
    const { send } = fakeFetch(imageResponse(png(600, 900), 'image/jpeg'));
    await expect(covers(send).find(ISBN)).resolves.toMatchObject({ width: 600, height: 900 });
  });

  it('accepts exactly the minimum size, 250 × 400', async () => {
    const { send } = fakeFetch(imageResponse(png(250, 400), 'image/png'));
    await expect(covers(send).find(ISBN)).resolves.toMatchObject({ width: 250, height: 400 });
  });

  it('follows only a redirect to Open Library or the Internet Archive, with a numeric cover id', async () => {
    for (const location of ['https://evil.example/2137711-L.jpg', 'http://archive.org/download/x/2137711-L.jpg', 'https://archive.org.evil.example/2137711-L.jpg', 'https://archive.org/download/x/cover-L.jpg']) {
      const { send, calls } = fakeFetch(imageResponse(jpeg(600, 900)), () => new Response(null, { status: 302, headers: { location } }));
      await expect(covers(send).find(ISBN)).resolves.toBeNull();
      expect(calls).toHaveLength(1);
    }
  });

  it('is unavailable, not « no cover », on a timeout, a network error or a server error', async () => {
    const slow = (async (_: unknown, init: RequestInit = {}) =>
      new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)))) as typeof fetch;
    await expect(covers(slow, 'contact@example.test', 20).find(ISBN)).rejects.toBeInstanceOf(CoverSourceUnavailable);
    const down = (async () => Promise.reject(new TypeError('fetch failed'))) as typeof fetch;
    await expect(covers(down).find(ISBN)).rejects.toBeInstanceOf(CoverSourceUnavailable);
    const { send } = fakeFetch(imageResponse(jpeg(600, 900)), () => new Response(null, { status: 503 }));
    await expect(covers(send).find(ISBN)).rejects.toBeInstanceOf(CoverSourceUnavailable);
  });

  it('sends nothing for an ISBN that is not a valid ISBN-13, nor without a contact', async () => {
    const { send, calls } = fakeFetch(imageResponse(jpeg(600, 900)));
    for (const isbn of ['9782266261547', '2266261548', '97822662615489', '978226626154X', '../9782266261548']) await expect(covers(send).find(isbn)).rejects.toThrow('ISBN-13');
    await expect(covers(send, null).find(ISBN)).resolves.toBeNull();
    expect(covers(send, null).configured).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
