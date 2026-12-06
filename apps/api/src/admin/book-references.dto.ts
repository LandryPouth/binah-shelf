import { ApiProperty, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsString, IsUUID, Matches } from 'class-validator';
import { EditionPatchDto } from '../catalog/public/index.js';
import { CharLength } from '../common/validation/char-length.js';
import { BookCondition, BookFormat, ListingStatus, Rayon, ReferenceStatus } from '../generated/prisma/enums.js';

/** Same bounds as a shop decision's reason (`SHOP_REVIEW_RULES` of packages/shared): 10 to 500 characters. */
export const REFERENCE_REASON_MIN = 10;
export const REFERENCE_REASON_MAX = 500;

/** Trimmed, inner spaces and line breaks collapsed: the reason is one paragraph of plain text. */
const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** No control or format character (zero-width, bidi override). */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** The decisions a reference's history shows (the journal's `REFERENCE_*` codes). */
export const ReferenceDecision = { APPROVED: 'APPROVED', CORRECTED: 'CORRECTED', MERGED: 'MERGED', REFUSED: 'REFUSED' } as const;
export type ReferenceDecision = (typeof ReferenceDecision)[keyof typeof ReferenceDecision];

/** « Fusionner »: into an approved edition (même édition), or under an approved work (autre édition de ce livre). */
export const MergeLevel = { EDITION: 'EDITION', WORK: 'WORK' } as const;
export type MergeLevel = (typeof MergeLevel)[keyof typeof MergeLevel];

/** `POST …/refuse`: the reason the seller reads, required. */
export class RefuseReferenceDto {
  @ApiProperty({ minLength: REFERENCE_REASON_MIN, maxLength: REFERENCE_REASON_MAX, example: 'Fiche en double, photo illisible.' })
  @Transform(tidy)
  @IsString()
  @CharLength(REFERENCE_REASON_MIN, REFERENCE_REASON_MAX)
  @Matches(PLAIN_TEXT)
  reason: string;
}

/** `POST …/merge`. */
export class MergeReferenceDto {
  @ApiProperty({ enum: Object.values(MergeLevel), enumName: 'MergeLevel', description: 'EDITION: `targetId` is an approved edition; WORK: an approved work' })
  @IsEnum(MergeLevel)
  level: MergeLevel;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  targetId: string;
}

/** `POST …/correct`: the fields to change before approving (the rules of a seller's correction, 04-04). */
export class CorrectReferenceDto extends OmitType(EditionPatchDto, ['notADuplicate'] as const) {}

/** A decision taken: where the copies are now. */
export class DecidedReferenceDto {
  @ApiProperty({ format: 'uuid', description: 'The reference decided (a merged one no longer exists)' }) id: string;
  @ApiProperty({ enum: Object.values(ReferenceDecision), enumName: 'ReferenceDecision' }) decision: ReferenceDecision;
  @ApiProperty({ format: 'uuid', description: 'The edition its copies are on now' }) editionId: string;
  @ApiProperty({ format: 'uuid', description: 'That edition’s work' }) workId: string;
}

export class ProposingShopDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Kiosque Mokolo' }) name: string;
}

/** The likely duplicate 04-04 stored, shown from a score of 50. */
export class DuplicateReferenceDto {
  @ApiProperty({ format: 'uuid' }) editionId: string;
  @ApiProperty({ format: 'uuid' }) workId: string;
  @ApiProperty({ minimum: 0, maximum: 100, example: 92 }) score: number;
  @ApiProperty() title: string;
  @ApiProperty() author: string;
  @ApiProperty({ type: String, nullable: true }) isbn: string | null;
  @ApiProperty({ type: String, nullable: true }) publisher: string | null;
  @ApiProperty({ type: Number, nullable: true }) publishedYear: number | null;
  @ApiProperty({ enum: BookFormat, enumName: 'BookFormat', nullable: true }) format: BookFormat | null;
  @ApiProperty({ enum: ReferenceStatus, enumName: 'ReferenceStatus', description: 'APPROVED: a merge target; else another proposal' }) status: ReferenceStatus;
}

/** A « Fiche livre » row of the guichet. */
export class QueuedReferenceDto {
  @ApiProperty({ format: 'uuid', description: 'The edition' }) id: string;
  @ApiProperty({ format: 'uuid' }) workId: string;
  @ApiProperty({ example: 'Sous l’orage' }) title: string;
  @ApiProperty({ example: 'Seydou Badian' }) author: string;
  @ApiProperty({ type: String, nullable: true, description: 'Null: « ISBN manquant »' }) isbn: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The check line of a row with no likely duplicate' }) publisher: string | null;
  @ApiProperty({ type: Number, nullable: true }) publishedYear: number | null;
  @ApiProperty({ type: String, format: 'date-time' }) submittedAt: string;
  @ApiProperty({ description: 'A new book; false: « une autre édition » of an approved work' }) newWork: boolean;
  @ApiProperty({ type: ProposingShopDto }) shop: ProposingShopDto;
  @ApiProperty({ type: DuplicateReferenceDto, nullable: true }) duplicate: DuplicateReferenceDto | null;
  @ApiProperty({ description: 'Copies attached, any shop, any status' }) copies: number;
  @ApiProperty({ type: [String], description: 'Up to 3 main photos of the attached copies' }) thumbnails: string[];
  @ApiProperty({ description: 'Proposed by the admin’s own shop: another admin decides it' }) ownedByYou: boolean;
}

export class ReferenceQueueDto {
  /** Oldest first; at most 200. */
  @ApiProperty({ type: [QueuedReferenceDto] }) items: QueuedReferenceDto[];
  @ApiProperty({ description: 'How many references wait in all; more than `items` when the queue is capped' }) total: number;
}

export class ReferenceWorkDto {
  @ApiProperty() title: string;
  @ApiProperty() author: string;
  @ApiProperty({ type: String, nullable: true, example: 'fr' }) language: string | null;
  @ApiProperty({ enum: Rayon, enumName: 'Rayon', nullable: true }) rayon: Rayon | null;
  @ApiProperty({ type: String, nullable: true }) summary: string | null;
  @ApiProperty({ enum: ReferenceStatus, enumName: 'ReferenceStatus' }) status: ReferenceStatus;
}

export class ReferenceEditionDto {
  @ApiProperty({ type: String, nullable: true }) isbn: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The ISBN a refusal gave back; desk only' }) refusedIsbn: string | null;
  @ApiProperty({ type: String, nullable: true }) publisher: string | null;
  @ApiProperty({ type: Number, nullable: true }) publishedYear: number | null;
  @ApiProperty({ enum: BookFormat, enumName: 'BookFormat', nullable: true }) format: BookFormat | null;
  @ApiProperty({ type: Number, nullable: true }) pages: number | null;
  @ApiProperty({ enum: ReferenceStatus, enumName: 'ReferenceStatus' }) status: ReferenceStatus;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) reviewedAt: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The refusal’s reason' }) reviewNote: string | null;
}

export class DeskCopyDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty() priceXaf: number;
  @ApiProperty({ enum: ListingStatus, enumName: 'ListingStatus' }) status: ListingStatus;
  @ApiProperty({ type: String, nullable: true }) photoUrl: string | null;
  @ApiProperty({ type: [String], description: 'Every photo of the copy, in order (story 04-03); the first is `photoUrl`' }) photos: string[];
  @ApiProperty() shopName: string;
}

export class ReferenceHistoryDto {
  @ApiProperty({ enum: Object.values(ReferenceDecision), enumName: 'ReferenceDecision' }) decision: ReferenceDecision;
  @ApiProperty({ type: String, format: 'date-time' }) at: string;
  @ApiProperty({ example: 'Mireille' }) by: string;
  @ApiProperty({ type: String, nullable: true }) reason: string | null;
}

/** `GET /v1/admin/book-references/{id}`: every field, the shop, the copies, the duplicate, the history. */
export class ReferenceDetailDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) workId: string;
  @ApiProperty({ type: String, format: 'date-time' }) submittedAt: string;
  @ApiProperty() newWork: boolean;
  @ApiProperty({ type: ReferenceWorkDto }) work: ReferenceWorkDto;
  @ApiProperty({ type: ReferenceEditionDto }) edition: ReferenceEditionDto;
  @ApiProperty({ type: ProposingShopDto }) shop: ProposingShopDto;
  @ApiProperty({ type: [DeskCopyDto] }) copies: DeskCopyDto[];
  @ApiProperty({ type: DuplicateReferenceDto, nullable: true }) duplicate: DuplicateReferenceDto | null;
  /** Oldest first. */
  @ApiProperty({ type: [ReferenceHistoryDto] }) history: ReferenceHistoryDto[];
  @ApiProperty() ownedByYou: boolean;
}
