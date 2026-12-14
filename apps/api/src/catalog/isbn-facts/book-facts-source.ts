import type { Allowance } from './account-allowance.js';

/** A book's own facts, as a source gives them (story 15-07): each one null when the source has none. */
export type BookFacts = {
  title: string | null;
  author: string | null;
  publisher: string | null;
  publishedYear: number | null;
  pages: number | null;
  language: string | null;
};

/** The facts' names, in the order the studio shows them (and a report names them). */
export const FACT_NAMES = ['title', 'author', 'publisher', 'publishedYear', 'pages', 'language'] as const;
export type FactName = (typeof FACT_NAMES)[number];

/** What the source found: the facts (a title and an author at least) and its record's key (`/books/OL…M`). */
export type FoundFacts = { facts: BookFacts & { title: string; author: string }; sourceId: string };

/** The source could not answer now (budget spent, timeout, network, server error, not configured): `UNKNOWN`, nothing kept. */
export class BookFactsUnavailable extends Error {}

/**
 * The asking account's own share of the source is spent (story 15-07 review round 2, P2): the
 * source was not asked for this account. A lookup says UNKNOWN; a write refuses and asks to retry
 * rather than write the book as typed, unchecked.
 */
export class AccountShareSpent extends BookFactsUnavailable {}

/**
 * Where a book's facts are read by ISBN-13 (story 15-07): a port, so no test reaches the network.
 * Adapter: `OpenLibraryFacts`; the e2e tests give it a played `fetch`, or a fake source.
 */
export abstract class BookFactsSource {
  /** Whether it may be asked at all (`OPEN_LIBRARY_CONTACT` set). */
  abstract readonly configured: boolean;
  /**
   * The facts of `isbn13` (a valid ISBN-13, else it throws), null when the source does not know it
   * or knows it without a title and an author; throws `BookFactsUnavailable` when it could not answer.
   * `allowance`: the asking account's share (each request takes one unit; refused: `AccountShareSpent`).
   */
  abstract find(isbn13: string, deadline?: AbortSignal, allowance?: Allowance): Promise<FoundFacts | null>;
}
