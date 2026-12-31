import { TERMS_VERSION, termsAccepted } from './terms.js';

describe('the terms version (story 13-03)', () => {
  it('is the one the web shows (packages/shared)', async () => {
    // A variable specifier, as for the account rules: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const shared = (await import(specifier)) as { TERMS_VERSION: string };
    expect(TERMS_VERSION).toBe(shared.TERMS_VERSION);
  }, 20_000);

  it('the current version or a newer one counts as accepted, never an older one or none', () => {
    expect(termsAccepted({ termsVersion: TERMS_VERSION })).toBe(true);
    // The version lowered again after a rollback: what was accepted is more recent.
    expect(termsAccepted({ termsVersion: String(Number(TERMS_VERSION) + 1) })).toBe(true);
    // Ordered as numbers, never as text.
    expect(termsAccepted({ termsVersion: '10' })).toBe(true);
    expect(termsAccepted({ termsVersion: null })).toBe(false);
    expect(termsAccepted({ termsVersion: '0' })).toBe(false);
  });
});
