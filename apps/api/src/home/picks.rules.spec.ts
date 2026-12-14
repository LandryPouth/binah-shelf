import { type Candidate, pickWeek, rankPicks, rankSimilar, type Signals, TASTES, weekStartAt } from './picks.rules.js';

const NOW = new Date('2026-11-27T10:00:00Z'); // Friday 27/11 in Douala
const READER = '11111111-1111-4111-8111-111111111111';

/** Monday 23/11 00:00 in Douala: the week of NOW began then. */
const WEEK_START = new Date('2026-11-22T23:00:00Z');

/** A book in stock; unless told, its stock settled with its newest copy when that was before the week. */
function book(id: string, over: Partial<Candidate> = {}): Candidate {
  const newestAt = over.newestAt ?? new Date('2026-11-20T10:00:00Z');
  const settledAt = newestAt.getTime() < WEEK_START.getTime() ? newestAt : null;
  return { bookId: id, rayon: 'ROMANS', language: 'fr', authorKey: `author ${id}`, hasUsed: false, newestAt, settledAt, ...over };
}

const noSignal: Signals = { tastes: [], rayons: [], authorKeys: [] };

describe('pickWeek (the week the picks hold for, Monday in Douala)', () => {
  it('is the Monday of the Douala week, whatever the day', () => {
    expect(pickWeek(new Date('2026-11-23T00:00:00Z'))).toBe('2026-11-23'); // Monday 01:00 Douala
    expect(pickWeek(NOW)).toBe('2026-11-23');
    expect(pickWeek(new Date('2026-11-29T22:59:59Z'))).toBe('2026-11-23'); // Sunday 23:59 Douala
    expect(pickWeek(new Date('2026-11-29T23:00:00Z'))).toBe('2026-11-30'); // Monday 00:00 Douala
  });

  it('weekStartAt is that Monday at 00:00 in Douala', () => {
    expect(weekStartAt(NOW)).toEqual(WEEK_START);
    expect(weekStartAt(new Date('2026-11-22T23:00:00Z'))).toEqual(WEEK_START);
    expect(weekStartAt(new Date('2026-11-22T22:59:59Z'))).toEqual(new Date('2026-11-15T23:00:00Z'));
  });

  it('turns at midnight in Douala, not in UTC', () => {
    // Sunday 22/11 at 23:30 UTC is already Monday 23/11 at 00:30 in Douala.
    expect(pickWeek(new Date('2026-11-22T23:30:00Z'))).toBe('2026-11-23');
  });
});

describe('rankPicks (« Pour vous, cette semaine »)', () => {
  it('keeps only books matching at least one signal, never one on the shelf or bought', () => {
    const signals: Signals = { tastes: ['ROMANS'], rayons: [], authorKeys: [] };
    const picks = rankPicks(
      [book('a'), book('b', { rayon: 'ESSAIS' }), book('shelved'), book('bought'), book('c')],
      signals,
      { excluded: new Set(['shelved', 'bought']), readerId: READER, now: NOW, limit: 4 },
    );
    expect(picks.map((p) => p.bookId).sort()).toEqual(['a', 'c']);
  });

  it('a reader with no signal gets no picks', () => {
    expect(rankPicks([book('a'), book('b')], noSignal, { excluded: new Set(), readerId: READER, now: NOW, limit: 4 })).toEqual([]);
  });

  it('books settled before the week first, by signals matched then settled week; this week’s arrivals only after them', () => {
    const signals: Signals = { tastes: ['ROMANS', 'USED'], rayons: [], authorKeys: ['mabanckou'] };
    const picks = rankPicks(
      [
        book('one', { newestAt: new Date('2026-11-26T10:00:00Z') }), // ROMANS
        book('two-old', { hasUsed: true, newestAt: new Date('2026-10-01T10:00:00Z') }), // ROMANS + USED
        book('three', { hasUsed: true, authorKey: 'mabanckou', newestAt: new Date('2026-09-01T10:00:00Z') }), // all three
        book('two-new', { hasUsed: true, newestAt: new Date('2026-11-25T10:00:00Z') }), // ROMANS + USED, this week
      ],
      signals,
      { excluded: new Set(), readerId: READER, now: NOW, limit: 4 },
    );
    expect(picks.map((p) => p.bookId)).toEqual(['three', 'two-old', 'two-new', 'one']);
    expect(picks.map((p) => p.matched)).toEqual([3, 2, 2, 1]);
  });

  it('match averages the kinds of signal the reader has (tastes each, rayon, author), never above 100', () => {
    const signals: Signals = { tastes: ['ROMANS', 'ENGLISH'], rayons: ['ROMANS'], authorKeys: ['adichie'] };
    const [pick] = rankPicks([book('x', { language: 'en', authorKey: 'adichie' })], signals, { excluded: new Set(), readerId: READER, now: NOW, limit: 4 });
    // Tastes 2 of 2, the shelf rayon, the author: 100 %.
    expect(pick).toMatchObject({ matched: 4, considered: 4, matchPercent: 100 });
    const [half] = rankPicks([book('y', { language: 'fr', authorKey: 'other' })], signals, { excluded: new Set(), readerId: READER, now: NOW, limit: 4 });
    // Tastes 1 of 2, the rayon, not the author: (½ + 1 + 0) ÷ 3.
    expect(half).toMatchObject({ matched: 2, considered: 4, matchPercent: 50 });
  });

  it('a full shelf does not dilute the match (review 11-07 round 1, Aïcha of the spec)', () => {
    // ROMANS and USED, a shelf of romans by 10 authors: a used roman by another author.
    const authors = Array.from({ length: 10 }, (_, i) => `auteur ${i}`);
    const signals: Signals = { tastes: ['ROMANS', 'USED'], rayons: ['ROMANS'], authorKeys: authors };
    const [pick] = rankPicks([book('used-roman', { hasUsed: true })], signals, { excluded: new Set(), readerId: READER, now: NOW, limit: 4 });
    // Signals counted one by one would say 3 of 13 (23 %); by kind it is tastes, rayon, no author.
    expect(pick!.matchPercent).toBe(67);
    const [byAuthor] = rankPicks([book('known', { hasUsed: true, authorKey: 'auteur 3' })], signals, { excluded: new Set(), readerId: READER, now: NOW, limit: 4 });
    expect(byAuthor!.matchPercent).toBe(100);
  });

  it('is stable within the week: the same candidates give the same picks every day of it', () => {
    const many = Array.from({ length: 30 }, (_, i) => book(`b${String(i).padStart(2, '0')}`));
    const signals: Signals = { tastes: ['ROMANS'], rayons: [], authorKeys: [] };
    const on = (now: Date) => rankPicks(many, signals, { excluded: new Set(), readerId: READER, now, limit: 4 }).map((p) => p.bookId);
    const monday = on(new Date('2026-11-23T08:00:00Z'));
    expect(on(NOW)).toEqual(monday);
    expect(on(new Date('2026-11-29T20:00:00Z'))).toEqual(monday);
    // Another reader, or another week, draws another order among equals.
    const otherWeek = on(new Date('2026-11-30T08:00:00Z'));
    const otherReader = rankPicks(many, signals, { excluded: new Set(), readerId: '22222222-2222-4222-8222-222222222222', now: NOW, limit: 4 }).map((p) => p.bookId);
    expect([otherWeek, otherReader].some((list) => list.join() !== monday.join())).toBe(true);
  });

  it('arrivals during the week never reorder the week’s picks (review 11-07 round 1, P1)', () => {
    const signals: Signals = { tastes: ['ROMANS'], rayons: [], authorKeys: [] };
    // Six romans settled over past weeks; Tuesday's picks.
    const settled = Array.from({ length: 6 }, (_, i) => book(`s${i}`, { newestAt: new Date(Date.parse('2026-11-10T10:00:00Z') + i * 86_400_000) }));
    const tuesday = new Date('2026-11-24T10:00:00Z');
    const before = rankPicks(settled, signals, { excluded: new Set(), readerId: READER, now: tuesday, limit: 4 }).map((p) => p.bookId);
    expect(before).toHaveLength(4);
    const unpicked = settled.find((b) => !before.includes(b.bookId))!;
    // Wednesday: a new matching roman (even one matching more), and a new copy of an unpicked book.
    const wednesday = [
      ...settled.map((b) => (b.bookId === unpicked.bookId ? { ...b, newestAt: new Date('2026-11-25T09:00:00Z'), hasUsed: true } : b)),
      book('new-roman', { newestAt: new Date('2026-11-25T08:00:00Z'), authorKey: 'mabanckou' }),
    ];
    const after = rankPicks(wednesday, signals, { excluded: new Set(), readerId: READER, now: new Date('2026-11-25T10:00:00Z'), limit: 4 }).map((p) => p.bookId);
    expect(after).toEqual(before);
    // The new roman still fills a place left: a pick sold out (no longer a candidate) is replaced by it.
    const soldOut = wednesday.filter((b) => b.bookId !== before[0]);
    const refilled = rankPicks(soldOut, signals, { excluded: new Set(), readerId: READER, now: new Date('2026-11-25T10:00:00Z'), limit: 6 }).map((p) => p.bookId);
    expect(refilled.at(-1)).toBe('new-roman');
  });

  it('tastes change the picks at once', () => {
    const books = [book('roman', { rayon: 'ROMANS' }), book('essai', { rayon: 'ESSAIS' }), book('bd', { rayon: 'BD_MANGAS' })];
    const opts = { excluded: new Set<string>(), readerId: READER, now: NOW, limit: 4 };
    expect(rankPicks(books, { ...noSignal, tastes: ['ROMANS'] }, opts).map((p) => p.bookId)).toEqual(['roman']);
    expect(rankPicks(books, { ...noSignal, tastes: ['ESSAIS', 'BD_MANGAS'] }, opts).map((p) => p.bookId).sort()).toEqual(['bd', 'essai']);
  });

  it('views count like the shelf: their rayon and author are signals', () => {
    const signals: Signals = { tastes: [], rayons: ['JEUNESSE'], authorKeys: ['faye'] };
    const picks = rankPicks(
      [book('kid', { rayon: 'JEUNESSE' }), book('faye', { authorKey: 'faye' }), book('none', { rayon: 'ESSAIS' })],
      signals,
      { excluded: new Set(), readerId: READER, now: NOW, limit: 4 },
    );
    expect(picks.map((p) => p.bookId).sort()).toEqual(['faye', 'kid']);
  });

  it('keeps at most `limit`', () => {
    const many = Array.from({ length: 10 }, (_, i) => book(`d${i}`));
    expect(rankPicks(many, { ...noSignal, tastes: ['ROMANS'] }, { excluded: new Set(), readerId: READER, now: NOW, limit: 4 })).toHaveLength(4);
  });

  it('the tastes are the 7 rayons, English and used', () => {
    expect(TASTES).toEqual(['ROMANS', 'SCOLAIRE', 'JEUNESSE', 'BUSINESS', 'BD_MANGAS', 'RELIGION', 'ESSAIS', 'ENGLISH', 'USED']);
  });
});

describe('rankSimilar (« Parce que vous avez aimé … »)', () => {
  const anchor = { bookId: 'anchor', rayon: 'ROMANS' as const, authorKey: 'miano' };

  it('shares the rayon or the author of the anchor, never the anchor, the shelf or a bought book; same author first', () => {
    const similar = rankSimilar(
      [
        book('anchor', { authorKey: 'miano' }),
        book('same-rayon', { newestAt: new Date('2026-11-26T10:00:00Z') }),
        book('same-author', { rayon: 'ESSAIS', authorKey: 'miano', newestAt: new Date('2026-01-01T10:00:00Z') }),
        book('other', { rayon: 'ESSAIS' }),
        book('kept', { authorKey: 'miano' }),
      ],
      anchor,
      { excluded: new Set(['kept']), readerId: READER, now: NOW, limit: 5 },
    );
    expect(similar).toEqual(['same-author', 'same-rayon']);
  });

  it('an anchor without a rayon matches by author only', () => {
    const similar = rankSimilar([book('r'), book('a', { authorKey: 'miano' })], { ...anchor, rayon: null }, { excluded: new Set(), readerId: READER, now: NOW, limit: 5 });
    expect(similar).toEqual(['a']);
  });
});
