import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { PlainText } from '../common/text-guard/plain-text.decorator.js';
import { CharLength } from '../common/validation/char-length.js';
import {
  DisputeDisagreeReason,
  DisputeEntryKind,
  DisputeEscalatedBy,
  DisputeOutcome,
  DisputeOutcomeBy,
  DisputeReason,
  DisputeSide,
  DisputeStatus,
} from '../generated/prisma/enums.js';
import { DISPUTE_DISAGREE_REASONS, DISPUTE_REASON_KEYS, DISPUTE_RULES, type DisputeReason as Reason, tidyDisputeText } from './dispute-rules.js';

/** No control or format character (zero-width, bidi override) but the line break: the text is read as plain text. */
const PLAIN_TEXT = /^(?:[^\p{Cc}\p{Cf}]|\n)*$/u;
/** The most lines a dispute may name (an order holds far fewer). */
const ITEMS_MAX = 50;

const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? tidyDisputeText(value) : value);
const lowerCaseIds = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((id: unknown) => (typeof id === 'string' ? id.toLowerCase() : id)) : value);

/**
 * A text of the thread: plain text, tidied, 10 to 1 000 characters, and no phone number, link, email
 * or HTML (story 14-02's guard: the parties already have WhatsApp, the thread is a record).
 */
function DisputeText(): PropertyDecorator {
  return (target, key) => {
    Transform(tidy)(target, key);
    IsString()(target, key);
    Matches(PLAIN_TEXT)(target, key);
    CharLength(DISPUTE_RULES.textMin, DISPUTE_RULES.textMax)(target, key);
    PlainText({ max: DISPUTE_RULES.textMax, multiline: true })(target, key);
  };
}

/** 0 to 3 photo uploads of the caller's own (`POST /v1/request-photos` or `/v1/seller/photo-uploads`). */
function PhotoIds(): PropertyDecorator {
  return (target, key) => {
    ApiPropertyOptional({ type: [String], format: 'uuid', maxItems: DISPUTE_RULES.photosMax, description: 'Ready uploads of the caller’s own, sent after the handover' })(target, key);
    IsOptional()(target, key);
    Transform(lowerCaseIds)(target, key);
    IsArray()(target, key);
    ArrayMaxSize(DISPUTE_RULES.photosMax)(target, key);
    IsUUID('all', { each: true })(target, key);
  };
}

/** `POST /v1/orders/{ref}/dispute`: « Un souci avec cette commande ? ». The reader is the session's. */
export class OpenDisputeDto {
  @ApiProperty({ enum: DisputeReason, enumName: 'DisputeReason', description: 'One of the closed list (rule R4); no OTHER' })
  @IsIn(DISPUTE_REASON_KEYS)
  reason: Reason;

  @ApiProperty({ minLength: DISPUTE_RULES.textMin, maxLength: DISPUTE_RULES.textMax, example: 'La couverture est déchirée et il manque les pages 40 à 48.' })
  @DisputeText()
  text: string;

  @ApiPropertyOptional({ type: [String], format: 'uuid', description: 'The order lines concerned; every line for NOT_HANDED_OVER and CODE_CONTESTED (ignored), the only one of a one-book order when left out' })
  @IsOptional()
  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMaxSize(ITEMS_MAX)
  @IsUUID('all', { each: true })
  itemIds?: string[];

  @PhotoIds()
  photoIds?: string[];
}

/** `POST …/dispute/messages`: « Répondre ». */
export class DisputeMessageDto {
  @ApiProperty({ minLength: DISPUTE_RULES.textMin, maxLength: DISPUTE_RULES.textMax })
  @DisputeText()
  text: string;

  @PhotoIds()
  photoIds?: string[];
}

/** `POST /v1/seller/orders/{ref}/dispute/disagree`: « Je ne suis pas d'accord ». */
export class DisagreeDisputeDto {
  @ApiProperty({ enum: DisputeDisagreeReason, enumName: 'DisputeDisagreeReason' })
  @IsIn(DISPUTE_DISAGREE_REASONS)
  reason: DisputeDisagreeReason;

  @ApiProperty({ minLength: DISPUTE_RULES.textMin, maxLength: DISPUTE_RULES.textMax })
  @DisputeText()
  text: string;

  @PhotoIds()
  photoIds?: string[];
}

/** `POST /v1/seller/orders/{ref}/dispute/refund`: « Rembourser » — every line of the order, or lines of the dispute. */
export class RefundDisputeDto {
  @ApiProperty({ type: [String], format: 'uuid', minItems: 1 })
  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ITEMS_MAX)
  @IsUUID('all', { each: true })
  itemIds: string[];
}

export class DisputeEntryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: DisputeSide, enumName: 'DisputeSide' }) side: DisputeSide;
  @ApiProperty({ enum: DisputeEntryKind, enumName: 'DisputeEntryKind' }) kind: DisputeEntryKind;
  @ApiProperty({ type: String, nullable: true, description: 'OPENED, MESSAGE and DISAGREE only' }) text: string | null;
  @ApiProperty({ enum: DisputeDisagreeReason, enumName: 'DisputeDisagreeReason', nullable: true }) disagreeReason: DisputeDisagreeReason | null;
  @ApiProperty({ type: [String], format: 'uuid', description: 'REFUND_AGREED: the lines refunded' }) itemIds: string[];
  @ApiProperty({ type: [String], description: 'Shown to the order’s parties only' }) photos: string[];
  @ApiProperty() createdAt: Date;
  @ApiProperty({ description: 'Written by the caller’s side' }) mine: boolean;
  @ApiProperty({ description: 'The author’s account was deleted since: « Compte supprimé »' }) authorDeleted: boolean;
}

export class DisputeItemDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ type: String, nullable: true, example: 'en', description: "The copy's language as ordered (ISO 639-1, story 15-15); null: none was kept" }) language: string | null;
  @ApiProperty() author: string;
  @ApiProperty() quantity: number;
  @ApiProperty() unitPriceXaf: number;
  @ApiProperty({ type: String, nullable: true }) photoUrl: string | null;
  @ApiProperty({ type: Date, nullable: true, description: 'The shop’s view only: its picking tick (story 07-07)' }) pickedAt: Date | null;
  @ApiProperty({ type: [String], description: 'The shop’s view only: the copy’s own photos today' }) copyPhotos: string[];
}

export class DisputeDetailDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: DisputeReason, enumName: 'DisputeReason' }) reason: DisputeReason;
  @ApiProperty({ enum: DisputeStatus, enumName: 'DisputeStatus' }) status: DisputeStatus;
  @ApiProperty({ type: [String], format: 'uuid' }) itemIds: string[];
  @ApiProperty({ enum: DisputeOutcome, enumName: 'DisputeOutcome', nullable: true }) outcome: DisputeOutcome | null;
  @ApiProperty({ type: [String], format: 'uuid' }) refundItemIds: string[];
  @ApiProperty({ enum: DisputeOutcomeBy, enumName: 'DisputeOutcomeBy', nullable: true }) outcomeBy: DisputeOutcomeBy | null;
  @ApiProperty({ enum: DisputeEscalatedBy, enumName: 'DisputeEscalatedBy', nullable: true }) escalatedBy: DisputeEscalatedBy | null;
  @ApiProperty() openedAt: Date;
  @ApiProperty({ type: Date, nullable: true }) shopAnsweredAt: Date | null;
  @ApiProperty({ type: Date, nullable: true, description: '« Marquer comme résolu » by the shop: the reader confirms' }) shopProposedResolvedAt: Date | null;
  @ApiProperty({ type: Date, nullable: true }) resolvedAt: Date | null;
  @ApiProperty({ type: Date, nullable: true }) escalatedAt: Date | null;
  @ApiProperty({ type: Date, nullable: true, description: 'The owner’s decision (story 09-05)' }) decidedAt: Date | null;
  @ApiProperty({ type: String, nullable: true, description: 'The owner’s reason, as written (story 09-05)' }) decisionReason: string | null;
  @ApiProperty({ description: 'From when a party may ask for Binah Shelf’s help' }) escalatesFrom: Date;
  @ApiProperty() canEscalate: boolean;
  @ApiProperty({ type: [DisputeEntryDto] }) entries: DisputeEntryDto[];
}

/** An order's dispute as a party sees it: the latest one (open or settled), and what may be opened now. */
export class DisputeViewDto {
  @ApiProperty() orderRef: string;
  @ApiProperty() storeName: string;
  @ApiProperty({ enum: DisputeReason, enumName: 'DisputeReason', isArray: true, description: 'The reasons the reader may open now; empty for the shop and while one is open' })
  openable: DisputeReason[];
  @ApiProperty({ type: [DisputeItemDto] }) items: DisputeItemDto[];
  @ApiProperty({ type: DisputeDetailDto, nullable: true }) dispute: DisputeDetailDto | null;
}
