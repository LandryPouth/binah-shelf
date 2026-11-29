/** What a search accepts and how a typed query is read, before any SQL. */

export const SEARCH_PAGE_SIZE = 24;
export const QUERY_MAX_LENGTH = 100;
/** Words beyond this are ignored: each one adds a condition to the query. */
const MAX_WORDS = 6;
/** From this length a word tolerates one typo; shorter words resemble too many others. */
export const FUZZY_MIN_LENGTH = 5;
/** Up to this length a word only matches the start of a word (« ma » → « Mariama », not « Amal »). */
export const PREFIX_MAX_LENGTH = 2;
/** Linking words, worth nothing to find a book: « vie de boy » looks for « vie boy ». */
const STOPWORDS = new Set('a à au aux avec d de des du en et l la le les par pour sur un une'.split(' '));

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

/**
 * The word with two neighbouring letters swapped (« oyoon » → « oyono »): trigrams
 * alone do not bring a swap close enough, so each variant is tried as an exact match.
 */
export function swappedLetters(word: string): string[] {
  const letters = Array.from(word);
  const variants = new Set<string>();
  for (let i = 0; i < letters.length - 1; i++) {
    const swapped = [...letters];
    [swapped[i], swapped[i + 1]] = [swapped[i + 1]!, swapped[i]!];
    variants.add(swapped.join(''));
  }
  variants.delete(word);
  return [...variants];
}
