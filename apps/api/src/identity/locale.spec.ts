import { describe, expect, it } from 'vitest';
import { localeOfAcceptLanguage } from './locale.js';

describe('the language of a sign-up that names none (Accept-Language)', () => {
  it('weighs the tags as the web does (review 12-01 round 2)', () => {
    expect(localeOfAcceptLanguage('de-DE, en;q=0.8, fr;q=0.5')).toBe('en');
    expect(localeOfAcceptLanguage('fr;q=0.5, en')).toBe('en');
    expect(localeOfAcceptLanguage('en-GB;q=0.9, fr;q=0.9')).toBe('en');
    expect(localeOfAcceptLanguage('en;q=0, fr;q=0.1')).toBe('fr');
  });

  it('anything else, or nothing, is French', () => {
    expect(localeOfAcceptLanguage(undefined)).toBe('fr');
    expect(localeOfAcceptLanguage('')).toBe('fr');
    expect(localeOfAcceptLanguage('de, es;q=0.5')).toBe('fr');
    expect(localeOfAcceptLanguage('en;q=abc')).toBe('fr');
  });
});
