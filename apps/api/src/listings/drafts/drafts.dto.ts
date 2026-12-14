import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { FACTS_ORIGINS, LOOKUP_STATUSES } from '../../catalog/public/index.js';
import { BookCondition, ListingStatus, Rayon } from '../../generated/prisma/enums.js';
import { PHOTOS_MAX } from '../listing-rules.js';
import { MISSING_CODES, type MissingCode } from './draft-rules.js';

/**
 * The studio's draft (story 15-06), saved as typed. Each field here is checked only for what the
 * draft may store (a type, a generous size): the create's own rules (length, bounds, plain text) are
 * checked on every save and answered as `errors`, the field kept. A value past these sizes is no
 * typing: 400 `VALIDATION_FAILED`, nothing saved.
 */
const STORED_TEXT_MAX = 2000;
const STORED_NUMBER_MAX = 1_000_000_000;

export class DraftBookDto {
  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  title?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  author?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  publisher?: string | null;

  @ApiProperty({ required: false, type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(-STORED_NUMBER_MAX)
  @Max(STORED_NUMBER_MAX)
  publishedYear?: number | null;

  @ApiProperty({ required: false, type: String, nullable: true, description: 'The year as typed when it is no number (« mille neuf cent… »): kept, named in `errors`, `publishedYear` null' })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  publishedYearText?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  isbn?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  language?: string | null;

  @ApiProperty({ required: false, enum: Rayon, enumName: 'Rayon', nullable: true })
  @IsOptional()
  @IsEnum(Rayon)
  rayon?: Rayon | null;

  @ApiProperty({ required: false, type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(-STORED_NUMBER_MAX)
  @Max(STORED_NUMBER_MAX)
  pages?: number | null;

  @ApiProperty({ required: false, type: String, nullable: true, description: 'The pages as typed when they are no number: kept, named in `errors`, `pages` null' })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  pagesText?: string | null;
}

export class DraftCopyDto {
  @ApiProperty({ required: false, enum: BookCondition, enumName: 'BookCondition', nullable: true })
  @IsOptional()
  @IsEnum(BookCondition)
  condition?: BookCondition | null;

  @ApiProperty({ required: false, type: Number, nullable: true, description: 'Whole francs CFA; 100–500 000 to publish' })
  @IsOptional()
  @IsInt()
  @Min(-STORED_NUMBER_MAX)
  @Max(STORED_NUMBER_MAX)
  priceXaf?: number | null;

  @ApiProperty({ required: false, type: String, nullable: true, description: 'The price as typed when it is no number (« deux mille »): kept, named in `errors`, `priceXaf` null' })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  priceText?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  description?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  sellerRef?: string | null;

  @ApiProperty({ required: false, type: Number, nullable: true, description: 'A new copy only (its opening stock, 1 when left out); a change keeps the stock panel’s' })
  @IsOptional()
  @IsInt()
  @Min(-STORED_NUMBER_MAX)
  @Max(STORED_NUMBER_MAX)
  quantity?: number | null;
}

export class DraftOtherTitleDto {
  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(STORED_TEXT_MAX)
  title?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  language?: string | null;
}

/** What the ISBN lookup said (story 15-07): reopened elsewhere, the draft shows the same locks without asking again. */
export class DraftIsbnLookupDto {
  @ApiProperty({ enum: LOOKUP_STATUSES, enumName: 'IsbnLookupStatus' })
  @IsIn(LOOKUP_STATUSES)
  status: (typeof LOOKUP_STATUSES)[number];

  @ApiProperty({ enum: FACTS_ORIGINS, enumName: 'FactsOrigin', nullable: true })
  @IsOptional()
  @IsIn(FACTS_ORIGINS)
  source: (typeof FACTS_ORIGINS)[number] | null;
}

/** `PATCH /v1/seller/drafts/:id`: the fields changed, and the revision the studio started from. */
export class SaveDraftDto {
  @ApiProperty({ minimum: 1, description: 'The revision this save starts from; another than the current one is 409 DRAFT_CHANGED' })
  @IsInt()
  @Min(1)
  revision: number;

  @ApiProperty({ required: false, type: DraftBookDto, description: 'The book fields changed: each one sent replaces the draft’s (null clears it), the others stay' })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DraftBookDto)
  book?: DraftBookDto;

  @ApiProperty({ required: false, type: String, format: 'uuid', nullable: true, description: 'The suggestion tapped, a hint as in a create; null drops it' })
  @IsOptional()
  @IsUUID()
  fromEditionId?: string | null;

  @ApiProperty({ required: false, type: String, format: 'uuid', nullable: true, description: 'Story 11-09: the reader’s request « Je l’ai » opened this draft for; publishing a new copy then answers it (checked at publish: an open request of the shop’s city, its book, a condition it accepts; else the copy is published alone). Null drops it; ignored on a change of a copy' })
  @IsOptional()
  @IsUUID()
  requestId?: string | null;

  @ApiProperty({ required: false, type: DraftCopyDto, description: 'The copy fields changed, as `book`' })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DraftCopyDto)
  copy?: DraftCopyDto;

  @ApiProperty({
    required: false,
    type: [String],
    format: 'uuid',
    maxItems: PHOTOS_MAX,
    description: 'The photos in order, replacing the draft’s: ready uploads of the shop (recent, or held by this draft, or the copy’s own), on no other listing and in no other draft; else 400 PHOTO_NOT_AVAILABLE',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PHOTOS_MAX)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  photoUploadIds?: string[];

  @ApiProperty({ required: false, type: String, format: 'uuid', nullable: true, description: 'One of the photos (else 400 MAIN_PHOTO_NOT_IN_PHOTOS); null: none chosen' })
  @IsOptional()
  @IsUUID()
  mainUploadId?: string | null;

  @ApiProperty({
    required: false,
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      '« Table des matières (si possible) » (story 11-05): one more ready upload, not among `photoUploadIds`, kept as the copy’s last photo; null drops it. A new copy’s only: a change keeps or drops the copy’s own (400 VALIDATION_FAILED otherwise)',
  })
  @IsOptional()
  @IsUUID()
  tableOfContentsUploadId?: string | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  useEditionCover?: boolean;

  @ApiProperty({ required: false, type: DraftOtherTitleDto, nullable: true, description: 'Replaces the draft’s; null: none' })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DraftOtherTitleDto)
  otherTitle?: DraftOtherTitleDto | null;

  @ApiProperty({ required: false, type: DraftIsbnLookupDto, nullable: true, description: 'Replaces the draft’s; null: none (the ISBN erased or changed)' })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DraftIsbnLookupDto)
  isbnLookup?: DraftIsbnLookupDto | null;
}

export class DraftPhotoDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() url: string;
}

export class DraftFieldErrorDto {
  @ApiProperty({ example: 'book.title', description: 'As a 400 would name it: `book.title`, `priceXaf`, `description`, `otherTitle.title`…' })
  field: string;

  @ApiProperty({ type: [String], example: ['maxLength'] })
  rules: string[];

  @ApiProperty({ required: false, type: Object, additionalProperties: { type: 'number' }, example: { max: 200 } })
  limits?: { min?: number; max?: number };
}

/** The request a draft answers (story 11-09 review): the studio names it and says when the copy will not answer it. */
export class DraftRequestDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ description: 'The catalogue book’s title when the request names one, else as the reader typed it' }) title: string;
  @ApiProperty({ enum: ['NEW_ONLY', 'USED', 'ANY'], description: 'The conditions the reader accepts' }) acceptedCondition: 'NEW_ONLY' | 'USED' | 'ANY';
  @ApiProperty({ minimum: 1, description: 'The request and every « moi aussi »' }) readers: number;
  @ApiProperty({ enum: ['BOOK', 'CONDITION'], nullable: true, description: 'Why the draft as saved would be published alone, without answering: BOOK, another title than the book the request names; CONDITION, a condition its reader refuses; null: it answers' })
  mismatch: 'BOOK' | 'CONDITION' | null;
}

export class DraftDto {
  @ApiProperty({ format: 'uuid' }) id: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'The copy this draft changes; null: a new copy' })
  listingId: string | null;

  @ApiProperty({ enum: ListingStatus, enumName: 'ListingStatus', nullable: true, description: 'The changed copy’s status: « Publier les modifications » for PUBLISHED, « Publier sur ma vitrine » otherwise' })
  listingStatus: ListingStatus | null;

  @ApiProperty({ minimum: 1 }) revision: number;
  @ApiProperty({ type: DraftBookDto }) book: DraftBookDto;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) fromEditionId: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Story 11-09: the request this new copy answers once published; null: none' })
  requestId: string | null;
  @ApiProperty({ type: DraftRequestDto, nullable: true, description: 'Story 11-09 review: the request as the studio shows it (« Pour la demande « … » »); null: none, or one the shop may no longer answer' })
  request: DraftRequestDto | null;
  @ApiProperty({ type: DraftCopyDto }) copy: DraftCopyDto;
  @ApiProperty({ type: [DraftPhotoDto], description: 'In order; a photo no longer available is left out' }) photos: DraftPhotoDto[];
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) mainUploadId: string | null;
  @ApiProperty({ type: DraftPhotoDto, nullable: true, description: '« Table des matières » (story 11-05), apart from `photos`; null: none, or no longer available' })
  tableOfContents: DraftPhotoDto | null;
  @ApiProperty() useEditionCover: boolean;
  @ApiProperty({ type: DraftOtherTitleDto, nullable: true }) otherTitle: DraftOtherTitleDto | null;
  @ApiProperty({ type: DraftIsbnLookupDto, nullable: true, description: 'What the ISBN lookup said (story 15-07); null: none kept, the studio looks the ISBN up' })
  isbnLookup: DraftIsbnLookupDto | null;

  @ApiProperty({ enum: MISSING_CODES, enumName: 'DraftMissingCode', isArray: true, description: 'What « Publier » still needs, in the studio’s order; empty: ready' })
  missing: MissingCode[];

  @ApiProperty({ type: [DraftFieldErrorDto], description: 'Fields kept in the draft that break the create’s rules, each with its rules and limits' })
  errors: DraftFieldErrorDto[];

  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

/** A line of « À compléter » (« Mes livres »). */
export class DraftSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) listingId: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'As typed; null: « Sans titre »' }) title: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The main photo, else the first' }) photoUrl: string | null;
  @ApiProperty({ enum: MISSING_CODES, enumName: 'DraftMissingCode', isArray: true }) missing: MissingCode[];
  @ApiProperty() updatedAt: string;
}

export class DraftsDto {
  @ApiProperty({ type: [DraftSummaryDto], description: 'The shop’s open drafts, last saved first: new copies and changes alike' })
  items: DraftSummaryDto[];
}

/** `details` of 409 DRAFT_CHANGED: the draft as it now is. */
export class DraftChangedDetailsDto {
  @ApiProperty({ type: DraftDto }) draft: DraftDto;
}

/** `details` of 409 DRAFT_INCOMPLETE. */
export class DraftIncompleteDetailsDto {
  @ApiProperty({ enum: MISSING_CODES, enumName: 'DraftMissingCode', isArray: true }) missing: MissingCode[];
}
