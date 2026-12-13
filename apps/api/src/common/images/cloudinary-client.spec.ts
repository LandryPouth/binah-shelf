import { CloudinaryAssetStore, ImageHostUnavailable } from './cloudinary-client.js';
import { signParams } from './cloudinary-signer.js';
import type { ImagesConfig } from './images.config.js';

const CONFIG: ImagesConfig = {
  cloudName: 'binah-test',
  apiKey: '123456789012345',
  apiSecret: 'test-only-cloudinary-secret',
  preset: 'binah_shelf_listings',
  assetFolder: 'binah-shelf/listings',
  coverFolder: 'binah-shelf/covers',
};
const PUBLIC_ID = 'binah-shelf/listings/0b7c1e9a-3f7e-4d2a-9d55-6a3c2a1d9e10';

/** A fake `fetch` answering `answer` and recording each call. */
function fakeFetch(answer: () => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const send = ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(answer());
  }) as unknown as typeof fetch;
  return { send, calls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('CloudinaryAssetStore', () => {
  it('reads an asset’s report from the Admin API, with basic auth and no secret in the URL', async () => {
    const { send, calls } = fakeFetch(() =>
      json({ public_id: PUBLIC_ID, version: 1796411361, format: 'jpg', bytes: 812_000, width: 1500, height: 2000, asset_folder: 'binah-shelf/listings', secure_url: 'x' }),
    );
    const report = await new CloudinaryAssetStore(CONFIG, send).read(PUBLIC_ID);
    expect(report).toEqual({ publicId: PUBLIC_ID, version: 1796411361, format: 'jpg', bytes: 812_000, width: 1500, height: 2000, assetFolder: 'binah-shelf/listings' });
    expect(calls[0]!.url).toBe(`https://api.cloudinary.com/v1_1/binah-test/resources/image/upload/${PUBLIC_ID}`);
    expect(calls[0]!.url).not.toContain(CONFIG.apiSecret);
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from(`${CONFIG.apiKey}:${CONFIG.apiSecret}`).toString('base64')}`);
  });

  it('an unknown asset is null; an unreadable or failed answer is unavailable', async () => {
    expect(await new CloudinaryAssetStore(CONFIG, fakeFetch(() => json({ error: {} }, 404)).send).read(PUBLIC_ID)).toBeNull();
    await expect(new CloudinaryAssetStore(CONFIG, fakeFetch(() => json({}, 500)).send).read(PUBLIC_ID)).rejects.toBeInstanceOf(ImageHostUnavailable);
    await expect(new CloudinaryAssetStore(CONFIG, fakeFetch(() => json({ public_id: PUBLIC_ID, bytes: '12' })).send).read(PUBLIC_ID)).rejects.toBeInstanceOf(
      ImageHostUnavailable,
    );
    const down = (() => Promise.reject(new TypeError('fetch failed'))) as unknown as typeof fetch;
    await expect(new CloudinaryAssetStore(CONFIG, down).read(PUBLIC_ID)).rejects.toBeInstanceOf(ImageHostUnavailable);
  });

  it('destroys with a signed call; « not found » counts as gone', async () => {
    const { send, calls } = fakeFetch(() => json({ result: 'ok' }));
    await new CloudinaryAssetStore(CONFIG, send).destroy(PUBLIC_ID);
    expect(calls[0]!.url).toBe('https://api.cloudinary.com/v1_1/binah-test/image/destroy');
    const body = new URLSearchParams(calls[0]!.init.body as URLSearchParams);
    expect(body.get('public_id')).toBe(PUBLIC_ID);
    expect(body.get('api_key')).toBe(CONFIG.apiKey);
    expect(body.get('signature')).toBe(
      signParams({ public_id: PUBLIC_ID, timestamp: Number(body.get('timestamp')), invalidate: 'true' }, CONFIG.apiSecret),
    );
    expect((calls[0]!.init.body as URLSearchParams).toString()).not.toContain(CONFIG.apiSecret);
    await new CloudinaryAssetStore(CONFIG, fakeFetch(() => json({ result: 'not found' })).send).destroy(PUBLIC_ID);
  });

  it('a refused or failed destroy rejects, so the row stays for the next cleanup', async () => {
    await expect(new CloudinaryAssetStore(CONFIG, fakeFetch(() => json({ error: {} }, 420)).send).destroy(PUBLIC_ID)).rejects.toBeInstanceOf(ImageHostUnavailable);
    await expect(new CloudinaryAssetStore(CONFIG, fakeFetch(() => json({ result: 'error' })).send).destroy(PUBLIC_ID)).rejects.toBeInstanceOf(ImageHostUnavailable);
  });

  it('an error message never holds the secret or the key', async () => {
    const error = (await new CloudinaryAssetStore(CONFIG, fakeFetch(() => json({}, 401)).send).read(PUBLIC_ID).catch((e: Error) => e)) as Error;
    expect(`${error.name}: ${error.message}`).not.toMatch(/test-only-cloudinary-secret|123456789012345/);
  });
  it('stores the bytes of a cover (story 15-01): a signed multipart upload to the cover folder, never a URL to fetch, answering its report', async () => {
    const COVER = 'binah-shelf/covers/9782266261548';
    const BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const { send, calls } = fakeFetch(() => json({ public_id: COVER, version: 1796411400, format: 'jpg', bytes: 52_000, width: 600, height: 900 }));
    const report = await new CloudinaryAssetStore(CONFIG, send).uploadImage(BYTES, 'jpeg', COVER, CONFIG.coverFolder);
    expect(report).toEqual({ publicId: COVER, version: 1796411400, format: 'jpg', bytes: 52_000, width: 600, height: 900, assetFolder: CONFIG.coverFolder });
    expect(calls[0]!.url).toBe('https://api.cloudinary.com/v1_1/binah-test/image/upload');
    const body = calls[0]!.init.body as FormData;
    const file = body.get('file') as Blob;
    expect(file.type).toBe('image/jpeg');
    expect(Buffer.from(await file.arrayBuffer())).toEqual(BYTES);
    expect(body.get('public_id')).toBe(COVER);
    expect(body.get('signature')).toBe(
      signParams({ public_id: COVER, asset_folder: CONFIG.coverFolder, overwrite: 'true', timestamp: Number(body.get('timestamp')) }, CONFIG.apiSecret),
    );
    expect([...body.values()].filter((v) => typeof v === 'string').join(' ')).not.toContain(CONFIG.apiSecret);
    await expect(new CloudinaryAssetStore(CONFIG, fakeFetch(() => json({ error: { message: 'Invalid image file' } }, 400)).send).uploadImage(BYTES, 'jpeg', COVER, CONFIG.coverFolder)).rejects.toBeInstanceOf(
      ImageHostUnavailable,
    );
  });

  it('an upload past the deadline left is unavailable, nothing sent when no time is left (story 15-01, review P3)', async () => {
    const { send, calls } = fakeFetch(() => json({}));
    await expect(new CloudinaryAssetStore(CONFIG, send).uploadImage(Buffer.from([1]), 'png', 'x/covers/1', CONFIG.coverFolder, 0)).rejects.toBeInstanceOf(ImageHostUnavailable);
    expect(calls).toHaveLength(0);
    const slow = (async (_: unknown, init: RequestInit = {}) =>
      new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)))) as typeof fetch;
    await expect(new CloudinaryAssetStore(CONFIG, slow).uploadImage(Buffer.from([1]), 'png', 'x/covers/1', CONFIG.coverFolder, 20)).rejects.toBeInstanceOf(ImageHostUnavailable);
  });
});
