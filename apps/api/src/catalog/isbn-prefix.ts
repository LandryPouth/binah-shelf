import { isbn13Of } from './isbn.js';

/*
 * « L'ISBN se complète en tapant » (story 15-09): what the seller typed in the studio's ISBN
 * field, read as the start of an ISBN, a complete one, or a complete one with a typo. Pure: the
 * catalogue query lives in `IsbnSuggestionsService`.
 */

/** The fewest characters the suggestions wait for. */
export const ISBN_PREFIX_MIN = 4;

/** What the catalogue is asked for the typed digits. */
export type IsbnPrefixSearch =
  /**
   * ISBNs starting with one of `prefixes` (an ISBN-13 being typed, or an old ISBN-10's `978` + digits),
   * and the edition of `exact` when the digits are also a complete ISBN-10 (group 978 or 979: Nigeria, Indonesia).
   */
  | { kind: 'prefix'; prefixes: string[]; exact: string | null }
  /** A complete valid ISBN (an ISBN-10 converted to its ISBN-13): that edition only. */
  | { kind: 'exact'; isbn: string }
  /** A complete ISBN with a wrong check digit: the valid ISBN-13s one typo away. */
  | { kind: 'typo'; typed: string; candidates: string[] };

/**
 * The typed text without its spaces and hyphens, upper-cased, or null when it is not 4 to 13
 * digits (an X allowed only as the 10th and last character, an ISBN-10's check value).
 */
export function cleanIsbnPrefix(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 40) return null;
  const digits = raw.replace(/[\s-]/g, '').toUpperCase();
  if (digits.length < ISBN_PREFIX_MIN || digits.length > 13) return null;
  return /^\d+$/.test(digits) || /^\d{9}X$/.test(digits) ? digits : null;
}

const BOOKLAND = /^97[89]/;

/** How `digits` (from `cleanIsbnPrefix`) is looked for. */
export function isbnPrefixSearch(digits: string): IsbnPrefixSearch {
  const bookland = BOOKLAND.test(digits);
  const exactOrTypo = (): IsbnPrefixSearch => {
    const isbn = isbn13Of(digits);
    return isbn ? { kind: 'exact', isbn } : { kind: 'typo', typed: digits, candidates: typoCandidates(digits) };
  };
  // 13 digits: a complete ISBN-13. Not in Bookland, it has a typo in its first digits (« 987… »): its candidates are.
  if (digits.length === 13) return exactOrTypo();
  if (digits.length === 10) {
    if (!bookland) return exactOrTypo();
    // 978/979 + 7 digits: an ISBN-13 being typed, or a complete ISBN-10 of group 978 or 979 (review 15-09): both are asked.
    return { kind: 'prefix', prefixes: [digits], exact: isbn13Of(digits) };
  }
  // Up to 9 digits may be an old ISBN-10 being typed, whatever its group: its ISBN-13 starts with 978 and the same digits
  // (its check digit is never compared).
  const prefixes = digits.length <= 9 ? [digits, `978${digits}`] : [digits];
  return { kind: 'prefix', prefixes, exact: null };
}

/**
 * The valid ISBNs one typo away from `typed` (a complete ISBN-13 or ISBN-10): one character
 * changed, or two neighbours swapped. Given as ISBN-13s, without duplicates; at most 9 × 13 + 12.
 */
export function typoCandidates(typed: string): string[] {
  const found = new Set<string>();
  const keep = (candidate: string) => {
    const isbn = isbn13Of(candidate);
    if (isbn) found.add(isbn);
  };
  const chars = typed.split('');
  const isbn10 = typed.length === 10;
  chars.forEach((current, i) => {
    // An ISBN-10's last character may be X; never elsewhere.
    const alphabet = isbn10 && i === 9 ? '0123456789X' : '0123456789';
    for (const replacement of alphabet) if (replacement !== current) keep(withAt(chars, i, replacement));
  });
  for (let i = 0; i + 1 < chars.length; i++) {
    if (chars[i] === chars[i + 1]) continue;
    const swapped = [...chars];
    [swapped[i], swapped[i + 1]] = [swapped[i + 1]!, swapped[i]!];
    keep(swapped.join(''));
  }
  // The typed ISBN itself is invalid, but an ISBN-10 and its ISBN-13 are one book: never offer what was typed.
  found.delete(typed);
  return [...found];
}

function withAt(chars: string[], i: number, replacement: string): string {
  const copy = [...chars];
  copy[i] = replacement;
  return copy.join('');
}
