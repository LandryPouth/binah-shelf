import {
  base32Decode,
  base32Encode,
  matchingStep,
  newTotpSecret,
  otpauthUri,
  stepAt,
  totpAt,
  TOTP_STEP_SECONDS,
} from './totp.js';

/** RFC 6238 appendix B, SHA-1: the 20-byte ASCII secret « 12345678901234567890 ». */
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');

describe('TOTP (RFC 6238, SHA-1, 6 digits, 30 s)', () => {
  it('gives the RFC 6238 SHA-1 values (last 6 digits of the 8-digit vectors)', () => {
    const vectors: [number, string][] = [
      [59, '287082'],
      [1111111109, '081804'],
      [1111111111, '050471'],
      [1234567890, '005924'],
      [2000000000, '279037'],
      [20000000000, '353130'],
    ];
    for (const [seconds, code] of vectors) expect([seconds, totpAt(RFC_SECRET, stepAt(seconds * 1000))]).toEqual([seconds, code]);
  });

  it('steps are 30 s long, counted from the Unix epoch', () => {
    expect(TOTP_STEP_SECONDS).toBe(30);
    expect(stepAt(0)).toBe(0);
    expect(stepAt(29_999)).toBe(0);
    expect(stepAt(30_000)).toBe(1);
  });

  it('accepts the code of this step and of one step either side, never two steps away', () => {
    const now = 1_234_567_890_000;
    const step = stepAt(now);
    for (const offset of [-1, 0, 1]) expect(matchingStep(RFC_SECRET, totpAt(RFC_SECRET, step + offset), now, null)).toBe(step + offset);
    for (const offset of [-2, 2]) expect(matchingStep(RFC_SECRET, totpAt(RFC_SECRET, step + offset), now, null)).toBeNull();
  });

  it('never accepts a step at or before the last one used (no replay)', () => {
    const now = 1_234_567_890_000;
    const step = stepAt(now);
    const code = totpAt(RFC_SECRET, step);
    expect(matchingStep(RFC_SECRET, code, now, step)).toBeNull();
    expect(matchingStep(RFC_SECRET, code, now, step + 1)).toBeNull();
    expect(matchingStep(RFC_SECRET, code, now, step - 1)).toBe(step);
    // The previous step's code is refused once a later step was used.
    expect(matchingStep(RFC_SECRET, totpAt(RFC_SECRET, step - 1), now, step)).toBeNull();
  });

  it('refuses anything but six digits', () => {
    const now = 1_234_567_890_000;
    const code = totpAt(RFC_SECRET, stepAt(now));
    for (const bad of ['', '12345', '1234567', `${code} `, ` ${code}`, 'abcdef', '１２３４５６', code.replace(/\d$/, 'x')])
      expect(matchingStep(RFC_SECRET, bad, now, null)).toBeNull();
  });

  it('base32 (RFC 4648, no padding) goes both ways; lower case and spaces are read', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
    expect(base32Decode('mzxw 6ytb oi').toString()).toBe('foobar');
    expect(() => base32Decode('MZXW1')).toThrow();
    const secret = newTotpSecret();
    expect(secret).toHaveLength(20);
    expect(base32Decode(base32Encode(secret)).equals(secret)).toBe(true);
    expect(newTotpSecret().equals(secret)).toBe(false);
  });

  it('builds the otpauth URI the apps read: issuer, account, SHA1, 6 digits, 30 s', () => {
    const uri = new URL(otpauthUri('aicha@example.com', 'MZXW6YTBOI'));
    expect(uri.protocol).toBe('otpauth:');
    expect(uri.host).toBe('totp');
    expect(decodeURIComponent(uri.pathname)).toBe('/Binah Shelf:aicha@example.com');
    expect(Object.fromEntries(uri.searchParams)).toEqual({
      secret: 'MZXW6YTBOI',
      issuer: 'Binah Shelf',
      algorithm: 'SHA1',
      digits: '6',
      period: '30',
    });
  });
});
