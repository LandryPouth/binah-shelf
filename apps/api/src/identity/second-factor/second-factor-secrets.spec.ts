import {
  hashRecoveryCode,
  newRecoveryCodes,
  normaliseRecoveryCode,
  openSecret,
  readSecondFactorKey,
  RECOVERY_ALPHABET,
  RECOVERY_CODE_COUNT,
  sealSecret,
} from './second-factor-secrets.js';

const KEY = Buffer.alloc(32, 7);
const keyText = KEY.toString('base64');

describe('second-factor secrets (story 10-07)', () => {
  it('reads SECOND_FACTOR_KEY: 32 bytes in base64; production refuses to start without it or with a short one', () => {
    expect(readSecondFactorKey({ SECOND_FACTOR_KEY: keyText, NODE_ENV: 'production' }).equals(KEY)).toBe(true);
    expect(() => readSecondFactorKey({ NODE_ENV: 'production' })).toThrow(/SECOND_FACTOR_KEY/);
    expect(() => readSecondFactorKey({})).toThrow(/SECOND_FACTOR_KEY/);
    expect(() => readSecondFactorKey({ NODE_ENV: 'production', SECOND_FACTOR_KEY: Buffer.alloc(16).toString('base64') })).toThrow(/32 bytes/);
  });

  it('development and tests use a fixed test key when none is set; a set key is still checked', () => {
    for (const NODE_ENV of ['development', 'test']) expect(readSecondFactorKey({ NODE_ENV })).toHaveLength(32);
    expect(() => readSecondFactorKey({ NODE_ENV: 'test', SECOND_FACTOR_KEY: 'short' })).toThrow(/32 bytes/);
  });

  it('seals the secret with AES-256-GCM: a fresh IV each time, opened back with the key, refused with another or when altered', () => {
    const secret = Buffer.from('12345678901234567890');
    const one = sealSecret(KEY, secret, 'u1');
    const two = sealSecret(KEY, secret, 'u1');
    expect(one.iv).toHaveLength(12);
    expect(one.iv.equals(two.iv)).toBe(false);
    expect(one.ciphertext.includes(secret)).toBe(false);
    expect(openSecret(KEY, one, 'u1').equals(secret)).toBe(true);
    expect(() => openSecret(Buffer.alloc(32, 8), one, 'u1')).toThrow();
    // Copied onto another account's row, it never opens (review 4).
    expect(() => openSecret(KEY, one, 'u2')).toThrow();
    const altered = Buffer.from(one.ciphertext);
    altered[0] = altered[0]! ^ 1;
    expect(() => openSecret(KEY, { ...one, ciphertext: altered }, 'u1')).toThrow();
  });

  it('makes 10 recovery codes of 10 characters from an unambiguous alphabet, all different', () => {
    expect(RECOVERY_CODE_COUNT).toBe(10);
    for (const ambiguous of ['0', 'O', '1', 'I', 'L']) expect(RECOVERY_ALPHABET).not.toContain(ambiguous);
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(new RegExp(`^[${RECOVERY_ALPHABET}]{10}$`));
  });

  it('hashes a recovery code with the pepper: same code same hash, another key another hash; typing is forgiving', () => {
    const [code] = newRecoveryCodes();
    const hash = hashRecoveryCode(KEY, code!);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(code!.toLowerCase());
    expect(hashRecoveryCode(KEY, code!)).toBe(hash);
    expect(hashRecoveryCode(Buffer.alloc(32, 8), code!)).not.toBe(hash);
    expect(normaliseRecoveryCode(` ${code!.slice(0, 5).toLowerCase()}-${code!.slice(5)} `)).toBe(code);
    expect(normaliseRecoveryCode('short')).toBeNull();
    expect(normaliseRecoveryCode('0000000000')).toBeNull();
  });
});
