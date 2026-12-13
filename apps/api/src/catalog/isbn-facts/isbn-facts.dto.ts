import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsString, Matches, Max, Min, ValidateIf } from 'class-validator';
import { PlainText } from '../../common/text-guard/plain-text.decorator.js';
import { given, LANGUAGE, REFERENCE_RULES, ReferenceText } from '../reference-text.js';
import { SellerEditionDto } from '../seller-editions.dto.js';
import { FACT_NAMES, type FactName } from './book-facts-source.js';

export const LOOKUP_STATUSES = ['CATALOGUE', 'FOUND', 'NONE', 'UNKNOWN'] as const;
export const FACTS_ORIGINS = ['CATALOGUE', 'OPEN_LIBRARY', 'ADMIN'] as const;
/** At most this long, a shop's note on a report. */
export const REPORT_NOTE_MAX = 300;
/** At most this long, the owner's reason for a correction or a dismissal. */
export const FACTS_REASON_MAX = 500;

/** A book's own facts (story 15-07), each null when unknown. */
export class BookFactsDto {
  @ApiProperty({ type: String, nullable: true, example: "Can't Hurt Me", description: 'As the source gives it: never translated nor re-cased' }) title: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'David Goggins', description: 'Several authors joined « A, B » (3 at most)' }) author: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'Lioncrest Publishing' }) publisher: string | null;
  @ApiProperty({ type: Number, nullable: true, example: 2018 }) publishedYear: number | null;
  @ApiProperty({ type: Number, nullable: true, example: 366 }) pages: number | null;
  @ApiProperty({ type: String, nullable: true, example: 'en', description: 'ISO 639-1' }) language: string | null;
}

/** The facts part of `GET /v1/seller/editions/by-isbn` (the cover is added by `listings`). */
export class IsbnFactsLookupDto {
  @ApiProperty({ example: '9781544512280', description: 'The ISBN-13 of what was typed (an ISBN-10 is turned into it)' }) isbn13: string;
  @ApiProperty({
    enum: LOOKUP_STATUSES,
    enumName: 'IsbnLookupStatus',
    description: 'CATALOGUE: an edition Binah knows; FOUND: read at Open Library or corrected by the owner; NONE: nobody knows it (manual entry); UNKNOWN: could not ask now (manual entry, « Réessayer »)',
  })
  status: (typeof LOOKUP_STATUSES)[number];
  @ApiProperty({ enum: FACTS_ORIGINS, enumName: 'FactsOrigin', nullable: true, description: 'Whose facts: « D’après le catalogue Binah », « D’après Open Library », « D’après Binah » (the owner\'s correction)' })
  source: (typeof FACTS_ORIGINS)[number] | null;
  @ApiProperty({ type: SellerEditionDto, nullable: true, description: 'The catalogue edition when CATALOGUE (`fromEditionId` once used)' }) edition: SellerEditionDto | null;
  @ApiProperty({ type: BookFactsDto, nullable: true }) facts: BookFactsDto | null;
  @ApiProperty({ enum: FACT_NAMES, enumName: 'FactName', isArray: true, description: 'The facts with a value: read-only in the studio, held by the server on every write' })
  locked: FactName[];
}

/** « Signaler une erreur » (story 15-07). */
export class FactsReportBodyDto {
  @ApiProperty({ enum: FACT_NAMES, enumName: 'FactName', isArray: true, minItems: 1, description: 'The facts the shop finds wrong, one at least' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(FACT_NAMES.length)
  @IsIn(FACT_NAMES, { each: true })
  fields: FactName[];

  @ApiProperty({ required: false, type: String, nullable: true, maxLength: REPORT_NOTE_MAX, description: 'Optional; no phone, link, email or HTML (story 14-02)' })
  @ValidateIf(given)
  @IsString()
  @ReferenceText(REPORT_NOTE_MAX)
  @PlainText({ max: REPORT_NOTE_MAX })
  note?: string | null;
}

/** A guichet row « Fiche à corriger ». */
export class FactsReportFieldDto {
  @ApiProperty({ enum: FACT_NAMES, enumName: 'FactName' }) field: FactName;
  @ApiProperty({ description: 'How many shops named it' }) shops: number;
}

export class FactsReportRowDto {
  @ApiProperty({ example: '9781544512280' }) isbn13: string;
  @ApiProperty({ type: BookFactsDto, description: 'What sellers see today (the edition\'s, else the stored facts)' }) facts: BookFactsDto;
  @ApiProperty({ enum: FACTS_ORIGINS, enumName: 'FactsOrigin', nullable: true }) source: (typeof FACTS_ORIGINS)[number] | null;
  @ApiProperty({ description: 'The editions of its work (a title corrected changes them all); 0 without an edition' }) editionsOfWork: number;
  @ApiProperty({ type: [FactsReportFieldDto] }) fields: FactsReportFieldDto[];
  @ApiProperty({ description: 'Shops with an open report' }) shops: number;
  @ApiProperty({ type: [String] }) notes: string[];
  @ApiProperty({ format: 'date-time', description: 'The oldest open report' }) since: string;
}

export class FactsReportListDto {
  @ApiProperty({ type: [FactsReportRowDto], description: 'One per ISBN with open reports, the oldest first' }) items: FactsReportRowDto[];
}

/** « Corriger » (story 15-07): the facts, for everyone, and why. */
export class FactsCorrectionDto {
  @ApiProperty({ maxLength: REFERENCE_RULES.titleMax })
  @ReferenceText(REFERENCE_RULES.titleMax)
  @PlainText({ max: REFERENCE_RULES.titleMax })
  title: string;

  @ApiProperty({ maxLength: REFERENCE_RULES.authorMax })
  @ReferenceText(REFERENCE_RULES.authorMax)
  @PlainText({ max: REFERENCE_RULES.authorMax })
  author: string;

  @ApiProperty({ type: String, nullable: true, maxLength: REFERENCE_RULES.publisherMax })
  @ValidateIf(given)
  @ReferenceText(REFERENCE_RULES.publisherMax)
  @PlainText({ max: REFERENCE_RULES.publisherMax })
  publisher: string | null;

  @ApiProperty({ type: Number, nullable: true, minimum: REFERENCE_RULES.yearMin, maximum: REFERENCE_RULES.yearMax })
  @ValidateIf(given)
  @IsInt()
  @Min(REFERENCE_RULES.yearMin)
  @Max(REFERENCE_RULES.yearMax)
  publishedYear: number | null;

  @ApiProperty({ type: Number, nullable: true, minimum: REFERENCE_RULES.pagesMin, maximum: REFERENCE_RULES.pagesMax })
  @ValidateIf(given)
  @IsInt()
  @Min(REFERENCE_RULES.pagesMin)
  @Max(REFERENCE_RULES.pagesMax)
  pages: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'en', description: 'ISO 639-1' })
  @ValidateIf(given)
  @IsString()
  @Matches(LANGUAGE)
  language: string | null;

  @ApiProperty({ maxLength: FACTS_REASON_MAX, description: 'Required: why (journaled)' })
  @ReferenceText(FACTS_REASON_MAX)
  reason: string;
}

/** « Ignorer »: an optional reason, journaled. */
export class FactsDismissDto {
  @ApiProperty({ required: false, type: String, nullable: true, maxLength: FACTS_REASON_MAX })
  @ValidateIf(given)
  @ReferenceText(FACTS_REASON_MAX)
  reason?: string | null;
}
