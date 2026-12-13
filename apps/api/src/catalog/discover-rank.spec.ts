import { describe, expect, it } from 'vitest';
import { badgeOf, type DiscoverRow, rankDiscover } from './discover-rank.js';

const NOW = new Date('2026-12-13T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

const row = (over: Partial<DiscoverRow> & Pick<DiscoverRow, 'slug'>): DiscoverRow => ({
  bookId: `id-${over.slug}`,
  rayon: 'ROMANS',
  buyers: 0,
  shopsCount: 1,
  firstAt: daysAgo(60),
  ...over,
});

describe('badgeOf (story 16-03)', () => {
  it('gives MUCH_ASKED from 2 distinct buyers, before NEW and MANY_SHOPS', () => {
    expect(badgeOf(row({ slug: 'a', buyers: 2, shopsCount: 5, firstAt: daysAgo(1) }), NOW)).toBe('MUCH_ASKED');
    expect(badgeOf(row({ slug: 'a', buyers: 1, shopsCount: 1 }), NOW)).toBeNull();
  });

  it('gives NEW within 14 days of the first public copy, before MANY_SHOPS', () => {
    expect(badgeOf(row({ slug: 'c', firstAt: daysAgo(14), shopsCount: 3 }), NOW)).toBe('NEW');
    expect(badgeOf(row({ slug: 'c', firstAt: new Date(daysAgo(14).getTime() - 1) }), NOW)).toBeNull();
  });

  it('gives MANY_SHOPS from 2 shops in stock, else none', () => {
    expect(badgeOf(row({ slug: 'b', shopsCount: 2 }), NOW)).toBe('MANY_SHOPS');
    expect(badgeOf(row({ slug: 'd', shopsCount: 1 }), NOW)).toBeNull();
  });
});

describe('rankDiscover (story 16-03)', () => {
  // Criterion 1's books: A 3 buyers, B 1 buyer 4 shops, C new, D old.
  const A = row({ slug: 'a', buyers: 3 });
  const B = row({ slug: 'b', buyers: 1, shopsCount: 4 });
  const C = row({ slug: 'c', firstAt: daysAgo(3), rayon: 'SCOLAIRE' });
  const D = row({ slug: 'd', firstAt: daysAgo(40), rayon: 'SCOLAIRE' });

  it('orders popular by buyers, then shops, then the newest first copy, with one badge each', () => {
    const { popular } = rankDiscover([D, C, B, A], NOW);
    expect(popular.map((b) => [b.slug, b.badge])).toEqual([
      ['a', 'MUCH_ASKED'],
      ['b', 'MANY_SHOPS'],
      ['c', 'NEW'],
      ['d', null],
    ]);
  });

  it('never lets a single buyer move a book up: below 2 buyers count as none', () => {
    const one = row({ slug: 'one', buyers: 1, firstAt: daysAgo(50) });
    const fresh = row({ slug: 'fresh', firstAt: daysAgo(5) });
    const { popular } = rankDiscover([one, fresh], NOW);
    expect(popular.map((b) => [b.slug, b.badge])).toEqual([
      ['fresh', 'NEW'],
      ['one', null],
    ]);
  });

  it('breaks a full tie by slug, so the order is total', () => {
    const same = { firstAt: daysAgo(30) };
    const { popular } = rankDiscover([row({ slug: 'zz', ...same }), row({ slug: 'aa', ...same })], NOW);
    expect(popular.map((b) => b.slug)).toEqual(['aa', 'zz']);
  });

  it('keeps at most 12 popular books and 6 per rayon', () => {
    const many = Array.from({ length: 20 }, (_, i) => row({ slug: `b${String(i).padStart(2, '0')}` }));
    const { popular, rayons } = rankDiscover(many, NOW);
    expect(popular).toHaveLength(12);
    expect(rayons).toHaveLength(1);
    expect(rayons[0]!.books).toHaveLength(6);
  });

  it('lists rayons in the chips order, books by shops then the newest, and no empty rayon', () => {
    const { rayons } = rankDiscover([C, D, A, B], NOW);
    expect(rayons.map((r) => [r.rayon, r.books.map((b) => b.slug)])).toEqual([
      ['ROMANS', ['b', 'a']],
      ['SCOLAIRE', ['c', 'd']],
    ]);
  });

  it('answers empty shelves for an empty catalogue', () => {
    expect(rankDiscover([], NOW)).toEqual({ popular: [], rayons: [] });
  });
});
