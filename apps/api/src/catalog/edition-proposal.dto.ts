import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';

/*
 * A book reference's fields (story 04-04, decided by the human on 02/12/2026; from story 04-07 a
 * shop types them in « Le livre », book-fields.dto.ts), within the bounds of 04-01's CHECKs
 * (BookEdition_publisher_length, _publishedYear_range, _pages_range, Book_summary_length,
 * Book_language_iso). Text is stored and shown as text (never HTML); control and format
 * characters (NUL, zero-width, bidi override) are refused. The web form keeps to the same
 * `REFERENCE_RULES` of packages/shared (reference-rules.spec.ts checks they agree).
 */
export const REFERENCE_RULES = {
  titleMax: 200,
  authorMax: 200,
  summaryMax: 1200,
  publisherMax: 200,
  yearMin: 1450,
  yearMax: 2100,
  pagesMin: 1,
  pagesMax: 10000,
  /** Long enough for any printed ISBN with its separators; the digits are checked by `isbn13Of`. */
  isbnTypedMax: 32,
} as const;

/** ISO 639-1: two lower-case letters (CHECK Book_language_iso). */
export const LANGUAGE = /^[a-z]{2}$/;
/** No control (NUL, escape) nor format (zero-width, bidi override) character. */
const VISIBLE_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** Trimmed, inner spaces collapsed; empty is none (`undefined`), `null` kept (a PATCH clears with it). */
export function tidy({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const text = value.trim().replace(/\s+/g, ' ');
  return text === '' ? undefined : text;
}

/** A text of 1 to `max` characters as the database counts them, with no hidden character. */
export function ReferenceText(max: number): PropertyDecorator {
  return (target: object, key: string | symbol) => {
    Transform(tidy)(target, key);
    CharLength(1, max)(target, key);
    Matches(VISIBLE_TEXT, { message: '$property must not hold a hidden character' })(target, key);
  };
}

/** Left out is none; on a PATCH, `null` clears the field. */
export const given = (_: object, value: unknown) => value !== undefined && value !== null;
