import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { BookFormat, Rayon } from '../generated/prisma/enums.js';

/*
 * A book reference's fields (story 04-04, decided by the human on 02/12/2026; from story 04-07 a
 * shop types them in « Le livre », book-fields.dto.ts, and the desk corrects them), within the bounds of 04-01's CHECKs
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

/**
 * A pending reference corrected at the desk (story 04-05; the shops' own correction route went
 * with story 04-07). Only the fields sent change; `null` clears an optional one. The work's
 * fields only while the work itself waits (a new book), never for « une autre édition » of an
 * approved work.
 */
export class EditionPatchDto {
  @ApiProperty({ required: false, maxLength: REFERENCE_RULES.titleMax })
  @ValidateIf((_: object, value: unknown) => value !== undefined)
  @ReferenceText(REFERENCE_RULES.titleMax)
  title?: string;

  @ApiProperty({ required: false, maxLength: REFERENCE_RULES.authorMax })
  @ValidateIf((_: object, value: unknown) => value !== undefined)
  @ReferenceText(REFERENCE_RULES.authorMax)
  author?: string;

  @ApiProperty({ required: false, example: 'fr' })
  @ValidateIf((_: object, value: unknown) => value !== undefined)
  @IsString()
  @Matches(LANGUAGE)
  language?: string;

  @ApiProperty({ required: false, enum: Rayon, enumName: 'Rayon' })
  @ValidateIf((_: object, value: unknown) => value !== undefined)
  @IsEnum(Rayon)
  rayon?: Rayon;

  @ApiProperty({ required: false, type: String, nullable: true, maxLength: REFERENCE_RULES.summaryMax })
  @ValidateIf(given)
  @ReferenceText(REFERENCE_RULES.summaryMax)
  summary?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true, description: 'ISBN-10 or ISBN-13 (400 ISBN_INVALID otherwise)' })
  @ValidateIf(given)
  @IsString()
  @MaxLength(REFERENCE_RULES.isbnTypedMax)
  @Transform(tidy)
  isbn?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true, maxLength: REFERENCE_RULES.publisherMax })
  @ValidateIf(given)
  @ReferenceText(REFERENCE_RULES.publisherMax)
  publisher?: string | null;

  @ApiProperty({ required: false, type: Number, nullable: true, minimum: REFERENCE_RULES.yearMin, maximum: REFERENCE_RULES.yearMax })
  @ValidateIf(given)
  @IsInt()
  @Min(REFERENCE_RULES.yearMin)
  @Max(REFERENCE_RULES.yearMax)
  publishedYear?: number | null;

  @ApiProperty({ required: false, enum: BookFormat, enumName: 'BookFormat', nullable: true })
  @ValidateIf(given)
  @IsEnum(BookFormat)
  format?: BookFormat | null;

  @ApiProperty({ required: false, type: Number, nullable: true, minimum: REFERENCE_RULES.pagesMin, maximum: REFERENCE_RULES.pagesMax })
  @ValidateIf(given)
  @IsInt()
  @Min(REFERENCE_RULES.pagesMin)
  @Max(REFERENCE_RULES.pagesMax)
  pages?: number | null;
  @ApiProperty({ required: false, description: '« Ce n\'est pas celui-ci »: a new title or author is close to references the seller saw; save anyway' })
  @ValidateIf((_: object, value: unknown) => value !== undefined)
  @IsBoolean()
  notADuplicate?: boolean;
}
