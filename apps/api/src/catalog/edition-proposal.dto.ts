import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { BookFormat, Rayon } from '../generated/prisma/enums.js';

/*
 * A reference a seller proposes (story 04-04, decided by the human on 02/12/2026): title, author,
 * language (ISO 639-1) and rayon required; the rest optional, within the bounds of 04-01's CHECKs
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
const LANGUAGE = /^[a-z]{2}$/;
/** No control (NUL, escape) nor format (zero-width, bidi override) character. */
const VISIBLE_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** Trimmed, inner spaces collapsed; empty is none (`undefined`), `null` kept (a PATCH clears with it). */
function tidy({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const text = value.trim().replace(/\s+/g, ' ');
  return text === '' ? undefined : text;
}

/** A text of 1 to `max` characters as the database counts them, with no hidden character. */
function ReferenceText(max: number): PropertyDecorator {
  return (target: object, key: string | symbol) => {
    Transform(tidy)(target, key);
    CharLength(1, max)(target, key);
    Matches(VISIBLE_TEXT, { message: '$property must not hold a hidden character' })(target, key);
  };
}

/** Left out is none; on a PATCH, `null` clears the field. */
const given = (_: object, value: unknown) => value !== undefined && value !== null;

/** « Un nouveau livre »: the work. */
export class ProposedWorkDto {
  @ApiProperty({ maxLength: REFERENCE_RULES.titleMax, example: 'Sous l’orage' })
  @ReferenceText(REFERENCE_RULES.titleMax)
  title: string;

  @ApiProperty({ maxLength: REFERENCE_RULES.authorMax, example: 'Seydou Badian' })
  @ReferenceText(REFERENCE_RULES.authorMax)
  author: string;

  @ApiProperty({ example: 'fr', description: 'ISO 639-1, two lower-case letters' })
  @IsString()
  @Matches(LANGUAGE)
  language: string;

  @ApiProperty({ enum: Rayon, enumName: 'Rayon' })
  @IsEnum(Rayon)
  rayon: Rayon;

  @ApiProperty({ required: false, maxLength: REFERENCE_RULES.summaryMax })
  @ValidateIf(given)
  @ReferenceText(REFERENCE_RULES.summaryMax)
  summary?: string;
}

/** The edition: every field optional. */
export class ProposedEditionDto {
  @ApiProperty({ required: false, example: '978-2-7087-0123-6', description: 'ISBN-10 or ISBN-13 with a valid check digit (else 400 ISBN_INVALID); stored as 13 digits' })
  @ValidateIf(given)
  @IsString()
  @MaxLength(REFERENCE_RULES.isbnTypedMax)
  @Transform(tidy)
  isbn?: string;

  @ApiProperty({ required: false, maxLength: REFERENCE_RULES.publisherMax, example: 'Présence Africaine' })
  @ValidateIf(given)
  @ReferenceText(REFERENCE_RULES.publisherMax)
  publisher?: string;

  @ApiProperty({ required: false, minimum: REFERENCE_RULES.yearMin, maximum: REFERENCE_RULES.yearMax, example: 1963 })
  @ValidateIf(given)
  @IsInt()
  @Min(REFERENCE_RULES.yearMin)
  @Max(REFERENCE_RULES.yearMax)
  publishedYear?: number;

  @ApiProperty({ required: false, enum: BookFormat, enumName: 'BookFormat' })
  @ValidateIf(given)
  @IsEnum(BookFormat)
  format?: BookFormat;

  @ApiProperty({ required: false, minimum: REFERENCE_RULES.pagesMin, maximum: REFERENCE_RULES.pagesMax })
  @ValidateIf(given)
  @IsInt()
  @Min(REFERENCE_RULES.pagesMin)
  @Max(REFERENCE_RULES.pagesMax)
  pages?: number;
}

/**
 * `PATCH /v1/seller/editions/{id}`: a pending reference corrected by the shop that proposed it.
 * Only the fields sent change; `null` clears an optional one. The work's fields only while the
 * work itself waits (a new book), never for « une autre édition » of an approved work.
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
