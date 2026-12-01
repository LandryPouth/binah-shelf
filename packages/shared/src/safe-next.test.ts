import { describe, expect, it } from 'vitest';
import { SAFE_NEXT_CASES, safeNext } from './safe-next.ts';

describe('safeNext', () => {
  it('keeps a path of this site, query and hash included; a repeated value counts by its first', () => {
    expect(safeNext('/search?q=amal')).toBe('/search?q=amal');
    expect(safeNext('/books/le-ventre#avis')).toBe('/books/le-ventre#avis');
    expect(safeNext(['/shelf', '/cart'])).toBe('/shelf');
    expect(safeNext(`/${'a'.repeat(2047)}`)).toHaveLength(2048);
  });

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/a\nb', '/login?next=/cart', '/signup#x', `/${'a'.repeat(2048)}`, '', 42, null])(
    'sends %j home',
    (next) => {
      expect(safeNext(next)).toBe('/');
    },
  );

  it('the shared cases cover both outcomes', () => {
    const answers = new Set(SAFE_NEXT_CASES.map((c) => safeNext(c) === '/'));
    expect(answers).toEqual(new Set([true, false]));
  });
});
