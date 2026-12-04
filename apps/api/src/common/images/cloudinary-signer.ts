import { createHash, timingSafeEqual } from 'node:crypto';

/** Parameters Cloudinary never signs (https://cloudinary.com/documentation/signatures). */
const UNSIGNED = new Set(['file', 'cloud_name', 'resource_type', 'api_key', 'signature']);

/**
 * The signature of a Cloudinary API call (upload, destroy): every parameter but `file`,
 * `cloud_name`, `resource_type` and `api_key`, sorted by name, `name=value` joined with `&`, the
 * secret appended, SHA-1 hex. An empty value is not sent, so not signed.
 */
export function signParams(params: Record<string, string | number>, apiSecret: string): string {
  const serialized = Object.keys(params)
    .filter((name) => !UNSIGNED.has(name) && String(params[name]) !== '')
    .sort()
    .map((name) => `${name}=${params[name]}`)
    .join('&');
  return createHash('sha1').update(serialized + apiSecret).digest('hex');
}

const HEX_SIGNATURE = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

/**
 * Whether `signature` is Cloudinary's for an upload of `publicId` at `version`
 * (https://cloudinary.com/documentation/response_signatures): `public_id=…&version=…` with the
 * secret appended, SHA-1 (or SHA-256, 64 characters), compared in constant time. Only the
 * public id and the version are signed: size, format and folder are read from Cloudinary.
 */
export function responseSignatureValid(publicId: string, version: number, signature: string, apiSecret: string): boolean {
  const given = signature.toLowerCase();
  if (!HEX_SIGNATURE.test(given)) return false;
  const algorithm = given.length === 64 ? 'sha256' : 'sha1';
  const expected = createHash(algorithm).update(`public_id=${publicId}&version=${version}${apiSecret}`).digest('hex');
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/**
 * How a listing photo is delivered: free transformations only (decided by the human on 02/12/2026,
 * no background removal nor « fond harmonisé »): a bounded size that never upscales, automatic
 * improvement, automatic format (HEIC arrives as a format the browser shows) and quality.
 */
export const DELIVERY_TRANSFORMATION = 'c_limit,h_1600,w_1600/e_improve/f_auto,q_auto';

/** The delivery URL of an uploaded photo, of the shape CHECK Listing_photoUrl_allowed and `allowedPhotoUrl` accept. */
export function deliveryUrl(cloudName: string, publicId: string, version: number): string {
  return `https://res.cloudinary.com/${cloudName}/image/upload/${DELIVERY_TRANSFORMATION}/v${version}/${publicId}`;
}
