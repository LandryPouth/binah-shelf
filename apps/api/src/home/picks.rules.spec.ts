import { type Candidate, type HeldPick, holdWeekPicks, type Pick, pickWeek, rankPicks, rankSimilar, type Signals, TASTES } from './picks.rules.js';

const NOW = new Date('2026-11-27T10:00:00Z'); // Friday 27/11 in Douala
const READER = '11111111-1111-4111-8111-111111111111';

/** A book in stock. */
function book(id: string, over: Partial<Candidate> = {}): Candidate {
  return { bookId: id, rayon: 'ROMANS', hasEnglish: false, authorKey: `author ${id}`, hasUsed: false, newestAt: new Date('2026-11-20T10:00:00Z'), ...over };
}

const noSignal: Signals = { tastes: [], rayons: [], authorKeys: [] };

describe('pickWeek (the week the picks hold for, Monday in Douala)', () => {
  it('is the Monday of the Douala week, whatever the day', () => {
    expect(pickWeek(new Date('2026-11-23T00:00:00Z'))).toBe('2026-11-23'); // Monday 01:00 Douala
    expect(pickWeek(NOW)).toBe('2026-11-23');
    expect(pickWeek(new Date('2026-11-29T22:59:59Z'))).toBe('2026-11-23'); // Sunday 23:59 Douala
    expect(pickWeek(new Date('2026-11-29T23:00:00Z'))).toBe('2026-11-30'); // Monday 00:00 Douala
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

  it('by signals matched, then the most recent arrival (the spec’s order, review 11-07 round 2 P3)', () => {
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
    expect(picks.map((p) => p.bookId)).toEqual(['three', 'two-new', 'two-old', 'one']);
    expect(picks.map((p) => p.matched)).toEqual([3, 2, 2, 1]);
  });

  it('match averages the kinds of signal the reader has (tastes each, rayon, author), never above 100', () => {
    const signals: Signals = { tastes: ['ROMANS', 'ENGLISH'], rayons: ['ROMANS'], authorKeys: ['adichie'] };
    const [pick] = rankPicks([book('x', { hasEnglish: true, authorKey: 'adichie' })], signals, { excluded: new Set(), readerId: READER, now: NOW, limit: 4 });
    // Tastes 2 of 2, the shelf rayon, the author: 100 %.
    expect(pick).toMatchObject({ matched: 4, considered: 4, matchPercent: 100 });
    const [half] = rankPicks([book('y', { hasEnglish: false, authorKey: 'other' })], signals, { excluded: new Set(), readerId: READER, now: NOW, limit: 4 });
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

describe('holdWeekPicks (the week’s list, review 11-07 rounds 1 and 2, P1)', () => {
  const today = (ids: string[], percent = 50): Pick[] => ids.map((bookId) => ({ bookId, matched: 1, considered: 1, matchPercent: percent }));
  const held: HeldPick[] = [
    { bookId: 'a', matchPercent: 67 },
    { bookId: 'b', matchPercent: 67 },
    { bookId: 'c', matchPercent: 50 },
    { bookId: 'd', matchPercent: 50 },
  ];
  const all = () => true;

  it('the first home of the week (or after new tastes) takes today’s ranking and holds it', () => {
    expect(holdWeekPicks(null, today(['x', 'y', 'z', 'w', 'v']), all, 4)).toEqual({
      picks: ['x', 'y', 'z', 'w'].map((bookId) => ({ bookId, matchPercent: 50 })),
      changed: true,
    });
  });

  it('a book back in stock, a new arrival or a pick partly sold never pushes a held pick out', () => {
    // Today's ranking puts a book back in stock (`back`) and a new arrival first, and drops `d`
    // (one of its two copies sold, its used flag gone): the held list stands, percents included.
    const result = holdWeekPicks(held, today(['back', 'new', 'a', 'b', 'c'], 100), all, 4);
    expect(result).toEqual({ picks: held, changed: false });
  });

  it('a held pick sold out, withdrawn or bought leaves its place to today’s best, the others keep theirs', () => {
    const showable = (bookId: string) => bookId !== 'b';
    const result = holdWeekPicks(held, today(['a', 'back', 'c', 'new'], 80), showable, 4);
    expect(result.picks.map((p) => p.bookId)).toEqual(['a', 'c', 'd', 'back']);
    expect(result.picks.map((p) => p.matchPercent)).toEqual([67, 50, 50, 80]);
    expect(result.changed).toBe(true);
  });

  it('a held pick that comes back in stock later keeps its place only while the list still holds it', () => {
    const refilled = holdWeekPicks(held, today(['x']), (bookId) => bookId !== 'b', 4).picks;
    // `b` back on sale: the list written back no longer holds it, so `x` stays.
    expect(holdWeekPicks(refilled, today(['b', 'x']), all, 4)).toEqual({ picks: refilled, changed: false });
  });

  it('never more than the limit, never a book today cannot show', () => {
    const result = holdWeekPicks([{ bookId: 'a', matchPercent: 50 }], today(['gone', 'y', 'z', 'w', 'v']), (id) => id !== 'gone', 4);
    expect(result.picks.map((p) => p.bookId)).toEqual(['a', 'y', 'z', 'w']);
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

describe('the held week, by book (story 15-14, criteria 5 and 6)', () => {
  const pick = (bookId: string, matchPercent = 50) => ({ bookId, matched: 1, considered: 2, matchPercent });
  const held = (...ids: string[]) => ids.map((bookId) => ({ bookId, matchPercent: 80 }));
  /** « en » was joined to « fr » (the older printing, so the work's id). */
  const joined = (bookId: string) => (bookId === 'en' ? 'fr' : bookId);
  const all = () => true;

  it('two held titles joined into one: the first keeps its place and percentage, the other’s place is filled', () => {
    expect(holdWeekPicks(held('en', 'a', 'fr'), [pick('fr'), pick('b'), pick('a')], all, 3, joined)).toEqual({
      picks: [{ bookId: 'en', matchPercent: 80 }, { bookId: 'a', matchPercent: 80 }, { bookId: 'b', matchPercent: 50 }],
      changed: true,
    });
  });

  it('one held title joined: it stays as held, and nothing is written; today’s ranking does not add the book again', () => {
    expect(holdWeekPicks(held('en'), [pick('fr'), pick('b')], all, 1, joined)).toEqual({ picks: held('en'), changed: false });
    expect(holdWeekPicks(held('en'), [pick('fr'), pick('b')], all, 2, joined).picks.map((p) => p.bookId)).toEqual(['en', 'b']);
  });

  it('a held pick whose book is gone leaves; showable is asked about the book', () => {
    const workOf = (bookId: string) => (bookId === 'gone' ? undefined : joined(bookId));
    const asked: string[] = [];
    const result = holdWeekPicks(held('gone', 'en'), [], (work) => asked.push(work) > 0, 4, workOf);
    expect(result).toEqual({ picks: held('en'), changed: true });
    expect(asked).toEqual(['fr']);
  });
});
