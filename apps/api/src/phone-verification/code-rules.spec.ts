import {
  CODE_TTL_MS,
  CODES_PER_HOUR,
  CODES_PER_NUMBER_PER_HOUR,
  MAX_ATTEMPTS,
  RESEND_AFTER_MS,
  VERIFIED_FOR_MS,
  codeState,
  codesMatch,
  generateCode,
  hashCode,
  countsAgainstLimits,
  issueDecision,
  numberDecision,
  purgeCutoffs,
  phoneCodePepper,
} from './code-rules.js';

const PEPPER = 'unit-test-pepper-of-at-least-thirty-two-chars';
const now = new Date('2026-12-01T12:00:00.000Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

describe('the code rules of the boards', () => {
  it('are 10 minutes, 3 tries, 3 codes an hour, 60 s before « Renvoyer », verified for 30 days', () => {
    expect([CODE_TTL_MS, MAX_ATTEMPTS, CODES_PER_HOUR, RESEND_AFTER_MS, VERIFIED_FOR_MS]).toEqual([
      10 * 60_000,
      3,
      3,
      60_000,
      30 * 24 * 3600_000,
    ]);
  });
});

describe('generateCode', () => {
  it('six digits, leading zeros kept, from the random source', () => {
    expect(generateCode(() => 471905)).toBe('471905');
    expect(generateCode(() => 42)).toBe('000042');
    for (let i = 0; i < 50; i++) expect(generateCode()).toMatch(/^[0-9]{6}$/);
  });
});

describe('hashCode / codesMatch', () => {
  it('a peppered hash bound to the account and the number, never the code itself', () => {
    const hash = hashCode('471905', { pepper: PEPPER, userId: 'u-1', phoneE164: '+237699124021' });
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('471905');
    // Another account, number or pepper: another hash, so a stolen row is useless elsewhere.
    for (const other of [
      { pepper: PEPPER, userId: 'u-2', phoneE164: '+237699124021' },
      { pepper: PEPPER, userId: 'u-1', phoneE164: '+237699124022' },
      { pepper: `${PEPPER}x`, userId: 'u-1', phoneE164: '+237699124021' },
    ])
      expect(hashCode('471905', other)).not.toBe(hash);
  });

  it('matches the right code only, in constant time over equal-length hashes', () => {
    const ctx = { pepper: PEPPER, userId: 'u-1', phoneE164: '+237699124021' };
    const stored = hashCode('471905', ctx);
    expect(codesMatch('471905', stored, ctx)).toBe(true);
    expect(codesMatch('471906', stored, ctx)).toBe(false);
    // A malformed stored value never throws (timingSafeEqual would on unequal lengths).
    expect(codesMatch('471905', 'abc', ctx)).toBe(false);
  });
});

describe('phoneCodePepper', () => {
  it('development and tests fall back to a fixed dev pepper; production requires 32+ characters', () => {
    expect(phoneCodePepper({ NODE_ENV: 'development' })).toMatch(/dev/);
    expect(phoneCodePepper({ NODE_ENV: 'test', PHONE_CODE_PEPPER: PEPPER })).toBe(PEPPER);
    expect(() => phoneCodePepper({ NODE_ENV: 'production' })).toThrow(/PHONE_CODE_PEPPER/);
    expect(() => phoneCodePepper({})).toThrow(/PHONE_CODE_PEPPER/);
    expect(() => phoneCodePepper({ NODE_ENV: 'production', PHONE_CODE_PEPPER: 'short' })).toThrow(/32/);
    expect(phoneCodePepper({ NODE_ENV: 'production', PHONE_CODE_PEPPER: PEPPER })).toBe(PEPPER);
  });
});

describe('codeState', () => {
  const row = { expiresAt: new Date(now.getTime() + 60_000), attempts: 0, consumedAt: null };

  it('live while unexpired, unconsumed and under 3 wrong tries', () => {
    expect(codeState(row, now)).toBe('live');
    expect(codeState({ ...row, attempts: 2 }, now)).toBe('live');
  });

  it('dead once expired (at the exact second too), consumed, or tried 3 times', () => {
    expect(codeState({ ...row, expiresAt: now }, now)).toBe('dead');
    expect(codeState({ ...row, expiresAt: ago(1) }, now)).toBe('dead');
    expect(codeState({ ...row, consumedAt: ago(5) }, now)).toBe('dead');
    expect(codeState({ ...row, attempts: 3 }, now)).toBe('dead');
    expect(codeState(null, now)).toBe('dead');
  });
});

describe('issueDecision', () => {
  const phone = '+237699124021';

  it('a first code is allowed', () => {
    expect(issueDecision([], phone, now)).toEqual({ ok: true });
  });

  it('a 4th code within the hour is refused until the oldest of the three leaves the hour', () => {
    const recent = [ago(50 * 60_000), ago(20 * 60_000), ago(5 * 60_000)].map((createdAt) => ({ createdAt, phoneE164: phone }));
    expect(issueDecision(recent, '+237699124099', now)).toEqual({ ok: false, reason: 'hourly', retryAfterMs: 10 * 60_000 });
    // Codes older than an hour do not count.
    const older = [ago(61 * 60_000), ago(20 * 60_000), ago(5 * 60_000)].map((createdAt) => ({ createdAt, phoneE164: phone }));
    expect(issueDecision(older, phone, now)).toEqual({ ok: true });
  });

  it('« Renvoyer » to the same number waits 60 s after the last code; another number does not', () => {
    const last = [{ createdAt: ago(30_000), phoneE164: phone }];
    expect(issueDecision(last, phone, now)).toEqual({ ok: false, reason: 'resend', retryAfterMs: 30_000 });
    expect(issueDecision([{ createdAt: ago(RESEND_AFTER_MS), phoneE164: phone }], phone, now)).toEqual({ ok: true });
    expect(issueDecision(last, '+237699124099', now)).toEqual({ ok: true });
  });

  it('the hourly limit wins over the resend delay', () => {
    const recent = [ago(40 * 60_000), ago(30 * 60_000), ago(10_000)].map((createdAt) => ({ createdAt, phoneE164: phone }));
    expect(issueDecision(recent, phone, now)).toMatchObject({ ok: false, reason: 'hourly' });
  });
});

describe('numberDecision: codes to one number, every account together (review 1)', () => {
  const at = (...minutes: number[]) => minutes.map((m) => ({ createdAt: ago(m * 60_000) }));

  it('5 codes an hour to one number, then wait until the oldest leaves the hour', () => {
    expect(CODES_PER_NUMBER_PER_HOUR).toBe(5);
    expect(numberDecision(at(50, 40, 30, 20), now)).toEqual({ ok: true });
    expect(numberDecision(at(50, 40, 30, 20, 10), now)).toEqual({ ok: false, reason: 'number', retryAfterMs: 10 * 60_000 });
    expect(numberDecision(at(70, 40, 30, 20, 10), now)).toEqual({ ok: true });
  });
});

describe('countsAgainstLimits: what a send costs (review 1)', () => {
  it('a sent, pending, number-refused or timed-out send counts; a provider that clearly refused does not', () => {
    expect(countsAgainstLimits(null)).toBe(true);
    expect(countsAgainstLimits('NOT_ON_WHATSAPP')).toBe(true);
    expect(countsAgainstLimits('INVALID_NUMBER')).toBe(true);
    // The code may have arrived: Meta did not answer in time.
    expect(countsAgainstLimits('PROVIDER_TIMEOUT')).toBe(true);
    expect(countsAgainstLimits('PROVIDER_UNAVAILABLE')).toBe(false);
    expect(countsAgainstLimits('PROVIDER_REFUSED')).toBe(false);
  });
});

describe('purgeCutoffs: what the daily job deletes (review 1)', () => {
  it('unverified codes once the limits and the callback no longer read them (24 h), verifications past 30 days', () => {
    expect(purgeCutoffs(now)).toEqual({ unverifiedBefore: ago(24 * 3600_000), verifiedBefore: ago(VERIFIED_FOR_MS) });
  });
});
