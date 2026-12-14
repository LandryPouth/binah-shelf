import { createHmac } from 'node:crypto';
import { signMetaBody, verifyMetaSignature, verifyTokenMatches } from './signature.js';

const APP_KEY = 'test-only-app-secret';
const BODY = Buffer.from('{"object":"whatsapp_business_account","entry":[]}');
/** Computed independently with node:crypto: the vector the check must accept. */
const KNOWN = `sha256=${createHmac('sha256', APP_KEY).update(BODY).digest('hex')}`;

describe('verifyMetaSignature (X-Hub-Signature-256 over the raw body)', () => {
  it('accepts the HMAC-SHA256 of the exact bytes under the app secret', () => {
    expect(verifyMetaSignature(BODY, KNOWN, APP_KEY)).toBe(true);
    expect(signMetaBody(BODY, APP_KEY)).toBe(KNOWN);
    // Hex case is not part of the secret: Meta sends lower case, upper case is the same bytes.
    expect(verifyMetaSignature(BODY, `sha256=${KNOWN.slice(7).toUpperCase()}`, APP_KEY)).toBe(true);
  });

  it('refuses the same body re-serialised, one byte changed, or another secret', () => {
    const reserialised = Buffer.from(JSON.stringify(JSON.parse(BODY.toString()), null, 1));
    expect(verifyMetaSignature(reserialised, KNOWN, APP_KEY)).toBe(false);
    const flipped = Buffer.from(BODY);
    flipped[3] = flipped[3]! ^ 1;
    expect(verifyMetaSignature(flipped, KNOWN, APP_KEY)).toBe(false);
    expect(verifyMetaSignature(BODY, KNOWN, 'another-secret')).toBe(false);
  });

  it('refuses a missing, repeated, sha1 or malformed header', () => {
    const sha1 = `sha1=${createHmac('sha1', APP_KEY).update(BODY).digest('hex')}`;
    for (const header of [undefined, '', sha1, KNOWN.slice(0, -2), `${KNOWN}00`, KNOWN.replace('sha256=', ''), [KNOWN, KNOWN], 'sha256=zz'])
      expect(verifyMetaSignature(BODY, header, APP_KEY)).toBe(false);
  });

  it('never accepts an empty secret', () => {
    expect(verifyMetaSignature(BODY, signMetaBody(BODY, ''), '')).toBe(false);
  });
});

describe('verifyTokenMatches (the handshake token)', () => {
  it('matches only the same token, whatever the lengths', () => {
    expect(verifyTokenMatches('token-1', 'token-1')).toBe(true);
    expect(verifyTokenMatches('token-2', 'token-1')).toBe(false);
    expect(verifyTokenMatches('token-1x', 'token-1')).toBe(false);
    expect(verifyTokenMatches(undefined, 'token-1')).toBe(false);
    expect(verifyTokenMatches(['token-1'], 'token-1')).toBe(false);
    expect(verifyTokenMatches('', '')).toBe(false);
  });
});
