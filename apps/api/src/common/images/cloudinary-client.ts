import type { ImagesConfig } from './images.config.js';
import { signParams } from './cloudinary-signer.js';

/** What Cloudinary itself says of a stored asset (Admin API): the only source of size, format and folder. */
export interface AssetReport {
  publicId: string;
  version: number;
  format: string;
  bytes: number;
  width: number;
  height: number;
  assetFolder: string;
}

/** Cloudinary could not be asked (down, timeout, refused): the caller answers 503 or retries later. */
export class ImageHostUnavailable extends Error {
  override readonly name = 'ImageHostUnavailable';
  constructor(readonly status?: number) {
    super(`Cloudinary unavailable${status ? ` (HTTP ${status})` : ''}`);
  }
}

/**
 * The network side of the photo uploads: read an asset's report, destroy an asset. Tests replace
 * it (`overrideProvider(AssetStore)`); in tests the real one has no network (images.module.ts).
 */
/** The image types an upload by the API may carry (story 15-01's covers). */
export type ImageType = 'jpeg' | 'png' | 'webp';

export abstract class AssetStore {
  /** The asset's report, or null when Cloudinary has no such asset. */
  abstract read(publicId: string): Promise<AssetReport | null>;
  /** Resolves once the asset is gone (or never existed); rejects with `ImageHostUnavailable` otherwise. */
  abstract destroy(publicId: string): Promise<void>;
  /**
   * Stores the image `bytes` (of `type`) at `publicId` in `assetFolder` (story 15-01: an edition
   * cover, the bytes the API already read and checked, never a URL for Cloudinary to fetch again)
   * and answers its report; rejects with `ImageHostUnavailable` when Cloudinary cannot, or past
   * `timeoutMs` (the caller's deadline left).
   */
  uploadImage(_bytes: Buffer, _type: ImageType, _publicId: string, _assetFolder: string, _timeoutMs?: number): Promise<AssetReport> {
    return Promise.reject(new ImageHostUnavailable());
  }
}

const DEFAULT_TIMEOUT_MS = 10_000;
const API = 'https://api.cloudinary.com/v1_1';

/**
 * Cloudinary's Admin API (`GET /resources/image/upload/{public_id}`, basic auth) and Upload API
 * (`POST /image/destroy`, signed), with `fetch`: two calls do not justify an SDK. Checked against
 * the account on 04/12/2026. Cloudinary's answers are untrusted: only well-typed fields are kept.
 * Neither the secret nor the key ever appears in a URL or an error message.
 */
export class CloudinaryAssetStore extends AssetStore {
  constructor(
    private readonly config: ImagesConfig,
    private readonly send_: typeof fetch = fetch,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {
    super();
  }

  async read(publicId: string): Promise<AssetReport | null> {
    const path = publicId.split('/').map(encodeURIComponent).join('/');
    const auth = Buffer.from(`${this.config.apiKey}:${this.config.apiSecret}`).toString('base64');
    const res = await this.call(`${API}/${this.config.cloudName}/resources/image/upload/${path}`, {
      headers: { authorization: `Basic ${auth}` },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new ImageHostUnavailable(res.status);
    return report(await res.json().catch(() => null));
  }

  async destroy(publicId: string): Promise<void> {
    const params = { public_id: publicId, timestamp: Math.floor(Date.now() / 1000), invalidate: 'true' };
    const body = new URLSearchParams({
      ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
      api_key: this.config.apiKey,
      signature: signParams(params, this.config.apiSecret),
    });
    const res = await this.call(`${API}/${this.config.cloudName}/image/destroy`, { method: 'POST', body });
    if (!res.ok) throw new ImageHostUnavailable(res.status);
    const result = ((await res.json().catch(() => null)) as { result?: unknown } | null)?.result;
    if (result !== 'ok' && result !== 'not found') throw new ImageHostUnavailable();
  }

  override async uploadImage(bytes: Buffer, type: ImageType, publicId: string, assetFolder: string, timeoutMs?: number): Promise<AssetReport> {
    const params = { public_id: publicId, asset_folder: assetFolder, overwrite: 'true', timestamp: Math.floor(Date.now() / 1000) };
    const body = new FormData();
    for (const [k, v] of Object.entries(params)) body.append(k, String(v));
    body.append('api_key', this.config.apiKey);
    body.append('signature', signParams(params, this.config.apiSecret));
    body.append('file', new Blob([new Uint8Array(bytes)], { type: `image/${type}` }), `${publicId.split('/').pop()}.${type === 'jpeg' ? 'jpg' : type}`);
    const res = await this.call(`${API}/${this.config.cloudName}/image/upload`, { method: 'POST', body }, timeoutMs);
    if (!res.ok) throw new ImageHostUnavailable(res.status);
    // The upload's answer may leave the folder out: it is the one asked.
    const answer = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return report({ asset_folder: assetFolder, ...answer });
  }

  private async call(url: string, init: RequestInit, timeoutMs = this.timeoutMs): Promise<Response> {
    if (timeoutMs <= 0) throw new ImageHostUnavailable();
    try {
      return await this.send_(url, { ...init, signal: AbortSignal.timeout(Math.min(timeoutMs, this.timeoutMs)) });
    } catch {
      throw new ImageHostUnavailable();
    }
  }
}

/** The report's fields, each of its type, or `ImageHostUnavailable` (an answer we cannot read). */
function report(body: unknown): AssetReport {
  const b = (body ?? {}) as Record<string, unknown>;
  const int = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);
  const text = (v: unknown) => (typeof v === 'string' ? v : null);
  const fields = {
    publicId: text(b.public_id),
    version: int(b.version),
    format: text(b.format),
    bytes: int(b.bytes),
    width: int(b.width),
    height: int(b.height),
    assetFolder: text(b.asset_folder),
  };
  if (Object.values(fields).some((v) => v === null)) throw new ImageHostUnavailable();
  return fields as AssetReport;
}

/** The store of a test run: no request ever leaves for Cloudinary (criterion 9 of story 04-03). */
export const noNetwork: typeof fetch = () => Promise.reject(new Error('No network to Cloudinary in tests: override AssetStore'));
