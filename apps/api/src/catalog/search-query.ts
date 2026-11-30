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

/** Past this length a word is matched exactly: its one-edit variants would cost more than they find. */
export const FUZZY_MAX_LENGTH = 30;

/**
 * `LIKE` patterns, already escaped, for a normalised word and every word one edit away
 * from it — one letter wrong, one too many, one missing, or two neighbours swapped
 * (« oyxno », « oyonno », « oyno », « oyoon » all lead to « oyono »). Words shorter than
 * FUZZY_MIN_LENGTH or longer than FUZZY_MAX_LENGTH only give the word itself.
 */
/**
 * Two pieces of the word, at least one of which survives any single edit: the letters
 * before its middle and the letters after it (an edit at or after the middle leaves the
 * first intact, one before it leaves the second). A book whose text has neither cannot
 * match any one-edit pattern, so the search checks these two cheap patterns first and the
 * variants only on what remains; both can be served by the trigram index. Already escaped.
 * Empty for a word matched exactly (outside the fuzzy lengths).
 */
export function oneEditAnchors(word: string): string[] {
  const letters = Array.from(word);
  if (letters.length < FUZZY_MIN_LENGTH || letters.length > FUZZY_MAX_LENGTH) return [];
  const middle = Math.floor((letters.length - 1) / 2);
  return [escapeLike(letters.slice(0, middle).join('')), escapeLike(letters.slice(middle + 1).join(''))];
}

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
