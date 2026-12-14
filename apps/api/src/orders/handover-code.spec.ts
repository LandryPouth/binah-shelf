import { randomBytes } from 'node:crypto';
import { handoverCodeSecret } from './handover.config.js';
import { handoverCode, handoverCodeMatches } from './handover-code.js';

const KEY = randomBytes(32).toString('hex');
const ORDER = '0b6f3c1e-6d1a-4a39-9b51-6a7c2f0e9d11';

describe('the handover code (story 09-01): HMAC of the order and its generation, never stored', () => {
  it('is four digits, the same every time it is computed', () => {
    const code = handoverCode(KEY, ORDER, 1);
    expect(code).toMatch(/^\d{4}$/);
    expect(handoverCode(KEY, ORDER, 1)).toBe(code);
  });

  it('known answer: the first 4 bytes of HMAC-SHA256(secret, "orderId:generation"), big-endian, mod 10 000 (review round 2)', () => {
    // HMAC-SHA256("binah-handover-known-answer-key-0001", "6f1c…6e7f:0") starts be628340: 3194127168 mod 10 000 = 7168.
    // A published test vector, never a key in use: anyone may recompute it.
    const vectorKey = 'binah-handover-known-answer-key-0001';
    const order = '6f1c2d4e-0b7a-4c3e-9f10-2a3b4c5d6e7f';
    expect(handoverCode(vectorKey, order, 0)).toBe('7168');
    expect(handoverCode(vectorKey, order, 1)).toBe('1419');
  });

  it('changes with the order, the generation and the secret', () => {
    // Over many orders the codes spread: a fixed or narrow code would let a seller guess it.
    const codes = new Set(Array.from({ length: 200 }, (_, i) => handoverCode(KEY, `${ORDER}-${i}`, 1)));
    expect(codes.size).toBeGreaterThan(150);
    const byGeneration = new Set([1, 2, 3, 4, 5].map((generation) => handoverCode(KEY, ORDER, generation)));
    expect(byGeneration.size).toBeGreaterThan(1);
    const bySecret = new Set(['s1', 's2', 's3', 's4', 's5'].map((secret) => handoverCode(`${KEY}-${secret}`, ORDER, 1)));
    expect(bySecret.size).toBeGreaterThan(1);
  });

  it('keeps its leading zeros', () => {
    const low = Array.from({ length: 2000 }, (_, i) => handoverCode(KEY, `${ORDER}-${i}`, 1)).find((code) => code.startsWith('0'));
    expect(low).toBeDefined();
    expect(low).toHaveLength(4);
  });

  it('matches the right code only, and nothing that is not exactly four digits', () => {
    const code = handoverCode(KEY, ORDER, 1);
    expect(handoverCodeMatches(KEY, ORDER, 1, code)).toBe(true);
    const wrong = String((Number(code) + 1) % 10_000).padStart(4, '0');
    expect(handoverCodeMatches(KEY, ORDER, 1, wrong)).toBe(false);
    // Another generation's code no longer matches.
    const next = handoverCode(KEY, ORDER, 2);
    if (next !== code) expect(handoverCodeMatches(KEY, ORDER, 1, next)).toBe(false);
    for (const given of [`${code}0`, code.slice(1), ` ${code}`, `${code.slice(0, 3)}a`, '', '٤٧١٩']) expect(handoverCodeMatches(KEY, ORDER, 1, given)).toBe(false);
  });

  it('the development key gives codes too', () => {
    expect(handoverCode(handoverCodeSecret({ NODE_ENV: 'test' }), ORDER, 1)).toMatch(/^\d{4}$/);
  });
});
