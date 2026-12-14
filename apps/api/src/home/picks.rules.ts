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

/** A book in stock the rules may choose: its rayon, language, author (normalised), a used copy in stock, and its newest copy. */
export type Candidate = {
  bookId: string;
  rayon: Rayon | null;
  language: string | null;
  authorKey: string;
  hasUsed: boolean;
  newestAt: Date;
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
 * « Pour vous, cette semaine »: the books meeting at least one of the reader's signals, never one
 * excluded; the most signals met first, then the most recent arrival week (a copy arriving during
 * this week counts as this week, so it does not reorder the week's list), then the week's draw.
 * `matchPercent` is honest: the share of the reader's signals the book meets.
 */
export function rankPicks(candidates: readonly Candidate[], signals: Signals, options: RankOptions): Pick[] {
  const keys = signalKeys(signals);
  if (keys.length === 0) return [];
  const week = pickWeek(options.now);
  return candidates
    .filter((book) => !options.excluded.has(book.bookId))
    .map((book) => {
      const matched = keys.filter((key) => meets(key, book)).length;
      const arrived = pickWeek(new Date(Math.min(book.newestAt.getTime(), options.now.getTime())));
      return { book, matched, arrived, turn: turn(week, options.readerId, book.bookId) };
    })
    .filter((row) => row.matched > 0)
    .sort((a, b) => b.matched - a.matched || b.arrived.localeCompare(a.arrived) || a.turn.localeCompare(b.turn))
    .slice(0, options.limit)
    .map((row) => ({
      bookId: row.book.bookId,
      matched: row.matched,
      considered: keys.length,
      matchPercent: Math.round((100 * row.matched) / keys.length),
    }));
}

/** The book « Parce que vous avez aimé … » is about: the reader's latest bought or shelved book. */
export type Anchor = { bookId: string; rayon: Rayon | null; authorKey: string };

/**
 * « Parce que vous avez aimé <livre> »: books sharing its author or its rayon, never itself nor an
 * excluded one; its author's first, then the most recent arrival week, then the week's draw.
 */
export function rankSimilar(candidates: readonly Candidate[], anchor: Anchor, options: RankOptions): string[] {
  const week = pickWeek(options.now);
  return candidates
    .filter((book) => book.bookId !== anchor.bookId && !options.excluded.has(book.bookId))
    .map((book) => ({
      book,
      sameAuthor: anchor.authorKey !== '' && book.authorKey === anchor.authorKey,
      sameRayon: anchor.rayon !== null && book.rayon === anchor.rayon,
      arrived: pickWeek(new Date(Math.min(book.newestAt.getTime(), options.now.getTime()))),
      turn: turn(week, options.readerId, book.bookId),
    }))
    .filter((row) => row.sameAuthor || row.sameRayon)
    .sort((a, b) => Number(b.sameAuthor) - Number(a.sameAuthor) || b.arrived.localeCompare(a.arrived) || a.turn.localeCompare(b.turn))
    .slice(0, options.limit)
    .map((row) => row.book.bookId);
}
