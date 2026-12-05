import { createHash } from 'node:crypto';
import { DELIVERY_TRANSFORMATION, deliveryUrl, responseSignatureValid, signParams } from './cloudinary-signer.js';

/*
 * Fixed vectors. The upload one is Cloudinary's own (https://cloudinary.com/documentation/signatures,
 * read 04/12/2026): every parameter but file, cloud_name, resource_type and api_key, sorted, joined
 * with &, the secret appended, SHA-1 hex. The response one follows its formula
 * (https://cloudinary.com/documentation/response_signatures): `public_id=…&version=…` + secret.
 * Its page prints b4ad47fb… for that string, which is not its SHA-1 (recorded in the story's
 * Decisions); the formula itself was checked against a real upload on 04/12/2026.
 */
/** The documentation's example API secret (not a real one). */
const DOC_VECTOR_KEY = 'abcd';

describe('signParams', () => {
  it('signs as Cloudinary documents it', () => {
    expect(
      signParams({ timestamp: 1315060510, public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop' }, DOC_VECTOR_KEY),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });

  it('leaves out api_key, file, cloud_name, resource_type and empty values', () => {
    const base = { timestamp: 1315060510, public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop' };
    expect(signParams({ ...base, api_key: '123', cloud_name: 'demo', resource_type: 'image', file: 'x', invalidate: '' }, DOC_VECTOR_KEY)).toBe(
      'bfd09f95f331f558cbd1320e67aa8d488770583e',
    );
  });

  it('changes with the secret and with any signed value', () => {
    const params = { timestamp: 1, public_id: 'a', upload_preset: 'p', asset_folder: 'f/listings' };
    const signature = signParams(params, 's1');
    expect(signParams(params, 's2')).not.toBe(signature);
    expect(signParams({ ...params, public_id: 'b' }, 's1')).not.toBe(signature);
    expect(signParams({ ...params, asset_folder: 'other' }, 's1')).not.toBe(signature);
  });
});

describe('responseSignatureValid', () => {
  // SHA-1 of « public_id=sample&version=1315060510abcd ».
  const signed = '912d90b6fe28aa6820cf928bc440a65a0f36e002';

  it('accepts the signature of public_id and version', () => {
    expect(responseSignatureValid('sample', 1315060510, signed, DOC_VECTOR_KEY)).toBe(true);
    expect(responseSignatureValid('sample', 1315060510, signed.toUpperCase(), DOC_VECTOR_KEY)).toBe(true);
  });

  it('rejects a forged response: another public id, version, secret, or a malformed signature', () => {
    expect(responseSignatureValid('sample2', 1315060510, signed, DOC_VECTOR_KEY)).toBe(false);
    expect(responseSignatureValid('sample', 1315060511, signed, DOC_VECTOR_KEY)).toBe(false);
    expect(responseSignatureValid('sample', 1315060510, signed, 'abce')).toBe(false);
    expect(responseSignatureValid('sample', 1315060510, signed.slice(0, 39), DOC_VECTOR_KEY)).toBe(false);
    expect(responseSignatureValid('sample', 1315060510, `${signed.slice(0, 39)}z`, DOC_VECTOR_KEY)).toBe(false);
    expect(responseSignatureValid('sample', 1315060510, '', DOC_VECTOR_KEY)).toBe(false);
    // Cloudinary's documented digest for this string is not its SHA-1: refused.
    expect(responseSignatureValid('sample', 1315060510, 'b4ad47fb4e25c7bf5f92a20089f9db59bc302313', DOC_VECTOR_KEY)).toBe(false);
  });

  it('accepts a SHA-256 signature too (an account limited to it)', () => {
    const sha256 = createHash('sha256').update('public_id=sample&version=1315060510abcd').digest('hex');
    expect(responseSignatureValid('sample', 1315060510, sha256, DOC_VECTOR_KEY)).toBe(true);
    expect(responseSignatureValid('sample', 1315060511, sha256, DOC_VECTOR_KEY)).toBe(false);
  });
});

describe('deliveryUrl', () => {
  const CHECK = /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\/[A-Za-z0-9/_.,-]+$/;

  it('builds an uploaded image URL with free transformations only: improvement, automatic format and quality, a bounded size', () => {
    const url = deliveryUrl('binah', 'binah-shelf/listings/0b7c1e9a-3f7e-4d2a-9d55-6a3c2a1d9e10', 1796411361);
    expect(url).toBe(
      `https://res.cloudinary.com/binah/image/upload/${DELIVERY_TRANSFORMATION}/v1796411361/binah-shelf/listings/0b7c1e9a-3f7e-4d2a-9d55-6a3c2a1d9e10`,
    );
    expect(DELIVERY_TRANSFORMATION).toBe('c_limit,h_1600,w_1600/e_improve/f_auto,q_auto');
    expect(url).not.toMatch(/background_removal|e_bgremoval|gen_|e_upscale/);
  });

  it('stays within CHECK Listing_photoUrl_allowed and 512 characters, even with the longest names the config accepts', () => {
    const url = deliveryUrl('c'.repeat(64), `${'f'.repeat(40)}/${'f'.repeat(40)}/${'f'.repeat(40)}/${'f'.repeat(40)}/listings/0b7c1e9a-3f7e-4d2a-9d55-6a3c2a1d9e10`, 9_999_999_999);
    expect(url).toMatch(CHECK);
    expect(url.length).toBeLessThanOrEqual(512);
    expect(url).not.toContain('..');
  });
});
