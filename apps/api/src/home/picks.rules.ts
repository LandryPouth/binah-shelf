import { createHash } from 'node:crypto';
import type { Rayon } from '../generated/prisma/enums.js';

/**
 * The connected home's rules (story 11-07): « Pour vous, cette semaine » and « Parce que vous
 * avez aimé … », chosen by simple rules, never AI (owner decisions 4–6). Pure: the service reads
 * the reader's signals and the books in stock, these functions only rank them.
 */

/** The tastes a reader may pick (owner decision 4): the 7 rayons, « En anglais », « Livres d'occasion ». */
export const TASTES = ['ROMANS', 'SCOLAIRE', 'JEUNESSE', 'BUSINESS', 'BD_MANGAS', 'RELIGION', 'ESSAIS', 'ENGLISH', 'USED'] as const;
export type Taste = (typeof TASTES)[number];

/** How many picks and similar books the home shows. */
export const PICKS_MAX = 4;
export const SIMILAR_MAX = 5;

/**
 * A book in stock the rules may choose: its rayon, language, author (normalised), whether a used
 * copy is in stock, its newest copy, and its newest copy published before this week began
 * (`settledAt`, null when all its copies in stock arrived this week). `hasUsed` reads the copies
 * published before the week when there are some, so a used copy arriving mid-week changes nothing.
 */
export type Candidate = {
  bookId: string;
  rayon: Rayon | null;
  language: string | null;
  authorKey: string;
  hasUsed: boolean;
  newestAt: Date;
  settledAt: Date | null;
};

/**
 * What the rules know of the reader: the tastes they chose, and the rayons and authors (normalised)
 * of their shelf, their orders and the books they opened, each counted once.
 */
export type Signals = { tastes: readonly Taste[]; rayons: readonly Rayon[]; authorKeys: readonly string[] };

export type RankOptions = {
  /** Never shown: the books on the shelf and those bought. */
  excluded: ReadonlySet<string>;
  readerId: string;
  now: Date;
  limit: number;
};

export type Pick = { bookId: string; matched: number; considered: number; matchPercent: number };

/** Africa/Douala keeps UTC+1 all year. */
const DOUALA_OFFSET_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The week the picks hold for: the Monday (`YYYY-MM-DD`) of the calendar week in Douala. A fixed
 * week, not `home-week.ts`'s rolling 7 days (which moves every day): the picks must be the same
 * the next day (AC 2), so they hold from Monday 00:00 to Sunday 23:59 in Douala.
 */
export function pickWeek(now: Date): string {
  const local = new Date(now.getTime() + DOUALA_OFFSET_MS);
  const fromMonday = (local.getUTCDay() + 6) % 7;
  return new Date(local.getTime() - fromMonday * DAY_MS).toISOString().slice(0, 10);
}

/** The instant the picks' week began: Monday 00:00 in Douala. */
export function weekStartAt(now: Date): Date {
  return new Date(Date.parse(`${pickWeek(now)}T00:00:00.000Z`) - DOUALA_OFFSET_MS);
}

/** The signal keys of a reader, each once: a taste and a shelf rayon of the same name are two signals. */
function signalKeys(signals: Signals): string[] {
  return [
    ...new Set([
      ...signals.tastes.map((taste) => `taste:${taste}`),
      ...signals.rayons.map((rayon) => `rayon:${rayon}`),
      ...signals.authorKeys.filter((key) => key !== '').map((key) => `author:${key}`),
    ]),
  ];
}

function meets(key: string, book: Candidate): boolean {
  const [kind, value] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (kind === 'author') return book.authorKey === value;
  if (kind === 'rayon') return book.rayon === value;
  if (value === 'ENGLISH') return book.language === 'en';
  if (value === 'USED') return book.hasUsed;
  return book.rayon === value;
}

/** The week's draw among equals: the same for a reader all week, another for another reader or week. */
function turn(week: string, readerId: string, bookId: string): string {
  return createHash('sha256').update(`${week}:${readerId}:${bookId}`).digest('hex');
}

/**
 * The week a book's stock settled: the week of its newest copy published before this week began,
 * or null when every copy of it in stock arrived this week. It never moves during the week, so a
 * copy arriving mid-week does not reorder the list (criterion 2).
 */
function settledWeek(book: Candidate, weekStart: Date): string | null {
  return book.settledAt !== null && book.settledAt.getTime() < weekStart.getTime() ? pickWeek(book.settledAt) : null;
}

/**
 * « % pour vous », honest (review 11-07 round 1): the average, over the kinds of signal the reader
 * has (tastes, rayons, authors), of how much of that kind the book meets. Tastes count each (a
 * reader of romans and used books, the book a used roman: all of it); a book has one rayon and one
 * author, so either kind is met or not. A long shelf no longer dilutes the number into noise, and
 * 100 % is reachable.
 */
function matchPercent(keys: readonly string[], book: Candidate): number {
  const kinds = new Map<string, { all: number; met: number }>();
  for (const key of keys) {
    const kind = key.slice(0, key.indexOf(':'));
    const row = kinds.get(kind) ?? { all: 0, met: 0 };
    row.all += 1;
    if (meets(key, book)) row.met += 1;
    kinds.set(kind, row);
  }
  const shares = [...kinds.entries()].map(([kind, row]) => (kind === 'taste' ? row.met / row.all : row.met > 0 ? 1 : 0));
  return Math.round((100 * shares.reduce((sum, share) => sum + share, 0)) / shares.length);
}

/**
 * « Pour vous, cette semaine »: the books meeting at least one of the reader's signals, never one
 * excluded. The books whose stock settled before this week come first (most signals met, then the
 * most recent settled week, then the week's draw): they make the week's list. Books whose copies
 * all arrived this week only fill the places left after them, so an arrival never pushes a pick
 * out mid-week (criterion 2); a pick sold out or bought is replaced on the next read.
 */
export function rankPicks(candidates: readonly Candidate[], signals: Signals, options: RankOptions): Pick[] {
  const keys = signalKeys(signals);
  if (keys.length === 0) return [];
  const week = pickWeek(options.now);
  const weekStart = weekStartAt(options.now);
  return candidates
    .filter((book) => !options.excluded.has(book.bookId))
    .map((book) => {
      const matched = keys.filter((key) => meets(key, book)).length;
      return { book, matched, settled: settledWeek(book, weekStart), turn: turn(week, options.readerId, book.bookId) };
    })
    .filter((row) => row.matched > 0)
    .sort(
      (a, b) =>
        Number(a.settled === null) - Number(b.settled === null) ||
        b.matched - a.matched ||
        (b.settled ?? '').localeCompare(a.settled ?? '') ||
        a.turn.localeCompare(b.turn),
    )
    .slice(0, options.limit)
    .map((row) => ({
      bookId: row.book.bookId,
      matched: row.matched,
      considered: keys.length,
      matchPercent: matchPercent(keys, row.book),
    }));
}

/** The book « Parce que vous avez aimé … » is about: the reader's latest bought or shelved book. */
export type Anchor = { bookId: string; rayon: Rayon | null; authorKey: string };

/**
 * « Parce que vous avez aimé <livre> »: books sharing its author or its rayon, never itself nor an
 * excluded one; its author's first, then the books settled before this week (most recent first),
 * then the week's draw.
 */
export function rankSimilar(candidates: readonly Candidate[], anchor: Anchor, options: RankOptions): string[] {
  const week = pickWeek(options.now);
  const weekStart = weekStartAt(options.now);
  return candidates
    .filter((book) => book.bookId !== anchor.bookId && !options.excluded.has(book.bookId))
    .map((book) => ({
      book,
      sameAuthor: anchor.authorKey !== '' && book.authorKey === anchor.authorKey,
      sameRayon: anchor.rayon !== null && book.rayon === anchor.rayon,
      settled: settledWeek(book, weekStart),
      turn: turn(week, options.readerId, book.bookId),
    }))
    .filter((row) => row.sameAuthor || row.sameRayon)
    .sort(
      (a, b) =>
        Number(b.sameAuthor) - Number(a.sameAuthor) ||
        Number(a.settled === null) - Number(b.settled === null) ||
        (b.settled ?? '').localeCompare(a.settled ?? '') ||
        a.turn.localeCompare(b.turn),
    )
    .slice(0, options.limit)
    .map((row) => row.book.bookId);
}
