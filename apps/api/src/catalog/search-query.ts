import { createHash } from 'node:crypto';
import type { SearchFilters } from './search-filters.js';
/** What a search accepts and how a typed query is read, before any SQL. */

/*
 * The bounds are the ones of `SEARCH_RULES` in packages/shared, which the web reads (the
 * API's build does not compile that package; search-query.spec.ts checks they agree).
 */
export const SEARCH_PAGE_SIZE = 24;
export const QUERY_MAX_LENGTH = 100;
/** The live search (story 06-05) answers from this many characters: one letter matches too much to help. */
export const SUGGEST_MIN_LENGTH = 2;
/** Books the live search shows, the first of the full search's first page. */
export const SUGGEST_SIZE = 4;
/** Author rows the live search shows at most. */
export const SUGGEST_AUTHORS = 2;
/** Far beyond any real catalogue; bounds the OFFSET a `?page=` request can ask for. */
export const SEARCH_MAX_PAGE = 1000;
/** Words beyond this are ignored: each one adds a condition to the query. */
const MAX_WORDS = 6;
/** From this length, counted on the word as typed, a word tolerates one typo; shorter words resemble too many others. */
export const FUZZY_MIN_LENGTH = 5;
/** Up to this length a word only matches the start of a word (« ma » → « Mariama », not « Amal »). */
export const PREFIX_MAX_LENGTH = 2;
/** Linking words, worth nothing to find a book: « vie de boy » looks for « vie boy ». */
const STOPWORDS = new Set('a à au aux avec d de des du en et l la le les par pour sur un une'.split(' '));

/** A C0 control or DEL: never typed, and a NUL byte cannot even be sent to Postgres as text. */
export function hasControlCharacter(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

export type SearchQuery =
  /** 13 digits once hyphens and spaces are removed: an ISBN-13. */
  | { kind: 'isbn'; text: string; digits: string }
  /** Words, each of which must be found in the book's title, author or ISBN. */
  | { kind: 'words'; text: string; words: string[] };

/** The query as the reader typed it, trimmed and with its spaces collapsed; null when out of bounds. */
export function readSearchQuery(raw: unknown): SearchQuery | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().replace(/\s+/g, ' ');
  if (text.length === 0 || text.length > QUERY_MAX_LENGTH) return null;
  // Tabs and line breaks are spaces by now; any other control character (a NUL byte, which
  // Postgres refuses in text, an escape) is not a search (review 06-05: it was a 500).
  if (hasControlCharacter(text)) return null;
  const digits = text.replace(/[\s-]/g, '');
  if (/^\d{13}$/.test(digits)) return { kind: 'isbn', text, digits };
  const all = text.split(' ');
  const meaningful = all.filter((word) => !STOPWORDS.has(word.toLowerCase()));
  // « Le » alone, or « de la », is still a search: keep the words when nothing else is left.
  const words = (meaningful.length > 0 ? meaningful : all).slice(0, MAX_WORDS);
  return { kind: 'words', text, words };
}

/** `%`, `_` and `\` matched literally by `LIKE` (whose default escape character is `\`). */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Past this length a word is matched exactly: its one-edit variants would cost more than they find. */
export const FUZZY_MAX_LENGTH = 30;

/**
 * Pieces of the typed word, already escaped, at least one of which the real word keeps
 * whatever the single edit: a book whose text has none of them cannot match any one-edit
 * pattern, so the search checks these first and the ~4n variants only on what remains.
 * Empty for a word matched exactly (outside the fuzzy lengths).
 *
 * - 7 letters or more: the letters before the middle and the letters after it, 3 or more
 *   each (an edit at or after the middle leaves the first intact, one before it the second);
 *   both can be served by the trigram index.
 * - 6 letters: the first three and the last three, plus the word with its two middle
 *   letters swapped, the one edit that touches both halves; all three are index-servable.
 * - 5 letters: the letters before the middle and after it, 2 each. No set of 3-letter
 *   pieces exists here: a wrong middle letter leaves only 2 letters on each side, and a
 *   2-letter piece has no trigram. Such a word is filtered on the table (the stored text,
 *   bounded by the statement timeout and the p95 test), never through the index.
 */
export function oneEditAnchors(word: string): string[] {
  const letters = Array.from(word);
  const n = letters.length;
  if (n < FUZZY_MIN_LENGTH || n > FUZZY_MAX_LENGTH) return [];
  const piece = (from: number, to: number) => escapeLike(letters.slice(from, to).join(''));
  if (n === 6) {
    const anchors = [piece(0, 3), piece(3, 6)];
    if (letters[2] !== letters[3]) anchors.push(escapeLike([...letters.slice(0, 2), letters[3]!, letters[2]!, ...letters.slice(4)].join('')));
    return anchors;
  }
  const middle = Math.floor((n - 1) / 2);
  return [piece(0, middle), piece(middle + 1, n)];
}

/**
 * `LIKE` patterns, already escaped, for a normalised word and every word one edit away
 * from it — one letter wrong, one too many, one missing, or two neighbours swapped
 * (« oyxno », « oyonno », « oyoon » all lead to « oyono »). Words shorter than
 * FUZZY_MIN_LENGTH or longer than FUZZY_MAX_LENGTH, as typed, only give the word itself:
 * « oyno » (4 letters) is matched exactly and does not find « oyono ».
 */
export function oneEditPatterns(word: string): string[] {
  const letters = Array.from(word); // in letters, so « é » is one, not its UTF-16 units
  const literal = (parts: string[]) => escapeLike(parts.join(''));
  const patterns = new Set([escapeLike(word)]);
  if (letters.length < FUZZY_MIN_LENGTH || letters.length > FUZZY_MAX_LENGTH) return [...patterns];
  for (let i = 0; i < letters.length; i++) {
    const before = literal(letters.slice(0, i));
    patterns.add(`${before}_${literal(letters.slice(i + 1))}`); // a wrong letter
    patterns.add(before + literal(letters.slice(i + 1))); // a letter too many
    if (i > 0) patterns.add(`${before}_${literal(letters.slice(i))}`); // a letter missing (inside the word; at its ends the substring match covers it)
    if (i < letters.length - 1 && letters[i] !== letters[i + 1]) {
      patterns.add(before + literal([letters[i + 1]!, letters[i]!]) + literal(letters.slice(i + 2))); // two neighbours swapped
    }
  }
  return [...patterns];
}

/**
 * The search a cursor belongs to (review 06-02, P3-4): a short hash of the words as matched
 * (an ISBN's digits, or the normalised words) and the filters, the conditions in a fixed
 * order. A cursor carries it, and one sent back under other words or filters is refused
 * (`INVALID_CURSOR`) instead of continuing from a place in another list. URL-safe, 8 characters.
 */
export function searchScope(query: SearchQuery | null, filters: SearchFilters, lang: string | null = null): string {
  // Case and accents never change what matches, so they never change the search.
  const words =
    query === null ? null : query.kind === 'isbn' ? `isbn:${query.digits}` : query.words.join(' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const { rayon, conditions, priceMin, priceMax, language, city, store } = filters;
  // The page's language orders the books (story 15-03): a cursor made on /fr does not continue /en.
  const key = JSON.stringify(lang === null ? [words, rayon, [...conditions].sort(), priceMin, priceMax, language, city, store] : [words, rayon, [...conditions].sort(), priceMin, priceMax, language, city, store, lang]);
  return createHash('sha256').update(key).digest('base64url').slice(0, SCOPE_LENGTH);
}

const SCOPE_LENGTH = 8;

/** The highest relevance rank (story 15-03): tier 3 × 4, a weak title (2), another language (1). */
export const RANK_MAX = 15;
const SCOPE = /^[A-Za-z0-9_-]{8}$/;

/** The orders a search can be read in (story 06-02); `relevance` by default. Same list as search-filters.ts. */
export type CursorSort = 'relevance' | 'price-asc' | 'price-desc' | 'newest';
const CURSOR_SORTS: readonly CursorSort[] = ['relevance', 'price-asc', 'price-desc', 'newest'];

/**
 * Where a page of results ends, so the next one starts right after it (keyset, review
 * round 3): a book whose last copy sells out between two pages leaves no gap and one that
 * appears leaves no duplicate, which an offset could not promise. One item per book (story
 * 04-10): the sort key of the page's last book in every order (rank, score, its lowest price,
 * its newest copy's publication in milliseconds, the book id), the order it was read in (a
 * cursor never continues another order), plus the page's number (shown, never used to skip),
 * and the search it belongs to (`scope`, `searchScope`). Opaque to the client. A shop's copies
 * (`GET /v1/search/copies`, one item per copy) page the same way on the copy's own keys, its
 * listing id last. Each list tags its cursors (`CursorKind`), so one list's cursor is refused by
 * the other instead of misread, and so is a cursor of the per-copy search of 06-02.
 */
export type SearchCursor = {
  page: number;
  sort: CursorSort;
  rank: number;
  score: number;
  /** The book's lowest price among the copies the search kept (a copy: its price). */
  priceXaf: number;
  /** The publication of the book's newest copy the search kept (a copy: its own). */
  createdMs: number;
  /** The book's id (a copy: its listing id). */
  id: string;
  scope: string;
};

/** Which list a cursor pages: the books of the search, or a shop's copies (story 04-10). */
export type CursorKind = 'book' | 'copy';
/** The cursor's first field, per list. */
const CURSOR_TAG: Record<CursorKind, string> = { book: 'b', copy: 'c' };

/** A cursor is short; anything longer is not one of ours. */
export const CURSOR_MAX_LENGTH = 240;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function encodeCursor(cursor: SearchCursor, kind: CursorKind = 'book'): string {
  const { page, sort, rank, score, priceXaf, createdMs, id, scope } = cursor;
  return Buffer.from(JSON.stringify([CURSOR_TAG[kind], page, rank, score, priceXaf, id, sort, createdMs, scope])).toString('base64url');
}

/** The cursor a client sent back, checked field by field (it is hostile input); null when it is not one. */
export function decodeCursor(raw: string, kind: CursorKind = 'book'): SearchCursor | null {
  if (raw.length > CURSOR_MAX_LENGTH || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!Array.isArray(value) || value.length !== 9 || value[0] !== CURSOR_TAG[kind]) return null;
  const [, page, rank, score, priceXaf, id, sort, createdMs, scope] = value as unknown[];
  const isInt = (n: unknown, min: number, max: number): n is number => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
  if (!isInt(page, 1, 1_000_000) || !isInt(rank, 0, RANK_MAX) || !isInt(priceXaf, 0, 2_147_483_647)) return null;
  if (!isInt(createdMs, 0, Number.MAX_SAFE_INTEGER)) return null;
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1) return null;
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  if (typeof sort !== 'string' || !(CURSOR_SORTS as readonly string[]).includes(sort)) return null;
  if (typeof scope !== 'string' || !SCOPE.test(scope)) return null;
  return { page, sort: sort as CursorSort, rank, score, priceXaf, createdMs, id, scope };
}
