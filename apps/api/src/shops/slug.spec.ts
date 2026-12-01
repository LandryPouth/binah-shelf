import { freeSlug, SLUG_MAX, slugify } from './slug.js';

describe('a shop slug', () => {
  it('drops accents, case and punctuation', () => {
    expect(slugify('Page Neuve')).toBe('page-neuve');
    expect(slugify('  Librairie Éclat — Mvog-Ada !  ')).toBe('librairie-eclat-mvog-ada');
    expect(slugify("L'Œuvre & Cie")).toBe('l-oeuvre-cie');
    expect(slugify('Page 237')).toBe('page-237');
  });

  it('is empty when the name has no letter or digit', () => {
    expect(slugify('!!!')).toBe('');
    expect(slugify('   ')).toBe('');
    expect(slugify('📚')).toBe('');
  });

  it('stays within its length, without a trailing hyphen', () => {
    const slug = slugify(`${'a'.repeat(SLUG_MAX - 1)} b`);
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX);
    expect(slug.endsWith('-')).toBe(false);
  });

  it('takes the first free suffix on a clash', () => {
    expect(freeSlug('page-237', [])).toBe('page-237');
    expect(freeSlug('page-237', ['page-237'])).toBe('page-237-2');
    expect(freeSlug('page-237', ['page-237', 'page-237-2', 'page-237-4'])).toBe('page-237-3');
  });
});
