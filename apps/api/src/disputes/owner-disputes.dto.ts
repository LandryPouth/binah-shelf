import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { DisputeDecidedAgainst, DisputeEntryKind, DisputeEscalatedBy, DisputeOutcome, DisputeReason, DisputeSide, DisputeStatus, OrderStatus } from '../generated/prisma/enums.js';
import { DECIDED_AGAINST, DECISION_OUTCOMES, DECISION_REASON_MAX, DECISION_REASON_MIN, type DecidedAgainst, type DecisionOutcome } from './dispute-decision.js';
import { DisputeEntryDto, DisputeItemDto } from './disputes.dto.js';

/** Trimmed, inner spaces and line breaks collapsed: the reason is one paragraph of plain text. */
const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** No control or format character (zero-width, bidi override) once tidied. */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;
const lowerCaseIds = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((id: unknown) => (typeof id === 'string' ? id.toLowerCase() : id)) : value);
/** The most lines a decision may name (an order holds far fewer). */
const ITEMS_MAX = 50;

/** `POST /v1/admin/disputes/{id}/decision` (story 09-05): one outcome, whom it goes against, and why. */
export class DecideDisputeDto {
  @ApiProperty({ enum: DECISION_OUTCOMES, enumName: 'DisputeOutcome', description: 'REFUND_ALL, REFUND_ITEMS (books among the dispute’s) or NO_REFUND' })
  @IsIn(DECISION_OUTCOMES)
  outcome: DecisionOutcome;

  @ApiPropertyOptional({ type: [String], format: 'uuid', description: 'REFUND_ITEMS: the books refunded, among the dispute’s; every line of the order is REFUND_ALL. None for NO_REFUND.' })
  @IsOptional()
  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMaxSize(ITEMS_MAX)
  @IsUUID('all', { each: true })
  itemIds?: string[];

  @ApiProperty({ enum: DECIDED_AGAINST, enumName: 'DisputeDecidedAgainst', description: 'A refund: SHOP or NONE; no refund: READER (« en faveur de la boutique ») or NONE (« sans suite »)' })
  @IsIn(DECIDED_AGAINST)
  decidedAgainst: DecidedAgainst;

  @ApiPropertyOptional({ type: Boolean, description: 'Story 18-01: that party made a false statement (its fault counts double). False when absent; with NONE, DISPUTE_DECISION_INVALID.' })
  @IsOptional()
  @IsBoolean()
  badFaith?: boolean;

  @ApiProperty({ minLength: DECISION_REASON_MIN, maxLength: DECISION_REASON_MAX, example: 'Les photos montrent des pages manquantes que l’annonce ne disait pas.' })
  @Transform(tidy)
  @IsString()
  @CharLength(DECISION_REASON_MIN, DECISION_REASON_MAX)
  @Matches(PLAIN_TEXT, { message: '$property must not hold a hidden character' })
  reason: string;
}

export class OwnerDisputeLastMessageDto {
  @ApiProperty({ enum: DisputeSide, enumName: 'DisputeSide' }) side: DisputeSide;
  @ApiProperty({ enum: DisputeEntryKind, enumName: 'DisputeEntryKind' }) kind: DisputeEntryKind;
  @ApiProperty({ type: String, nullable: true, description: 'Its first 140 characters, if it is a text' }) text: string | null;
  @ApiProperty() createdAt: Date;
}

/** One row of « Litiges »: an escalated dispute waiting for the owner. */
export class OwnerDisputeRowDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() orderRef: string;
  @ApiProperty() storeName: string;
  @ApiProperty({ enum: DisputeReason, enumName: 'DisputeReason' }) reason: DisputeReason;
  @ApiProperty({ enum: DisputeEscalatedBy, enumName: 'DisputeEscalatedBy' }) escalatedBy: DisputeEscalatedBy;
  @ApiProperty() openedAt: Date;
  @ApiProperty() escalatedAt: Date;
  @ApiProperty({ type: OwnerDisputeLastMessageDto, nullable: true }) lastMessage: OwnerDisputeLastMessageDto | null;
}

export class OwnerDisputeListDto {
  @ApiProperty({ type: [OwnerDisputeRowDto], description: 'Oldest escalation first, at most 200' }) items: OwnerDisputeRowDto[];
  @ApiProperty({ description: 'Every escalated dispute, past the 200 rows' }) total: number;
}

/** `GET /v1/admin/disputes/count`: the guichet's « N litiges à trancher », without the rows. */
export class OwnerDisputeCountDto {
  @ApiProperty({ description: 'Every escalated dispute' }) total: number;
}

export class ReaderHistoryDto {
  @ApiProperty() opened: number;
  @ApiProperty() refunded: number;
  @ApiProperty() decidedAgainst: number;
}

export class ShopHistoryDto {
  @ApiProperty() received: number;
  @ApiProperty() refunded: number;
  @ApiProperty() decidedAgainst: number;
}

/** Each party's disputes over the 12 months before now: counts only, no label nor score (epic 18). */
export class DisputeHistoryDto {
  @ApiProperty({ type: ReaderHistoryDto }) reader: ReaderHistoryDto;
  @ApiProperty({ type: ShopHistoryDto }) shop: ShopHistoryDto;
}

export class OwnerOrderStepsDto {
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }) status: OrderStatus;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: Date, nullable: true }) paidAt: Date | null;
  @ApiProperty({ type: Date, nullable: true }) acceptedAt: Date | null;
  @ApiProperty({ type: Date, nullable: true }) readyAt: Date | null;
  @ApiProperty({ type: Date, nullable: true }) handedOverAt: Date | null;
  @ApiProperty({ description: 'Confirmed by hand by Binah Shelf (story 09-03)' }) handedOverByAdmin: boolean;
}

/** One dispute as the owner reads it (`GET /v1/admin/disputes/{id}`), and the answer of a decision. */
export class OwnerDisputeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() orderRef: string;
  @ApiProperty() storeName: string;
  @ApiProperty({ type: String, nullable: true, description: 'Null once the reader’s account is deleted' }) readerName: string | null;
  @ApiProperty({ type: OwnerOrderStepsDto }) order: OwnerOrderStepsDto;
  @ApiProperty({ enum: DisputeReason, enumName: 'DisputeReason' }) reason: DisputeReason;
  @ApiProperty({ enum: DisputeStatus, enumName: 'DisputeStatus' }) status: DisputeStatus;
  @ApiProperty({ type: [String], format: 'uuid' }) itemIds: string[];
  @ApiProperty({ enum: DisputeOutcome, enumName: 'DisputeOutcome', nullable: true }) outcome: DisputeOutcome | null;
  @ApiProperty({ type: [String], format: 'uuid' }) refundItemIds: string[];
  @ApiProperty({ enum: DisputeEscalatedBy, enumName: 'DisputeEscalatedBy', nullable: true }) escalatedBy: DisputeEscalatedBy | null;
  @ApiProperty() openedAt: Date;
  @ApiProperty({ type: Date, nullable: true }) escalatedAt: Date | null;
  @ApiProperty({ type: Date, nullable: true }) decidedAt: Date | null;
  @ApiProperty({ type: String, nullable: true }) decisionReason: string | null;
  @ApiProperty({ enum: DisputeDecidedAgainst, enumName: 'DisputeDecidedAgainst', nullable: true }) decidedAgainst: DisputeDecidedAgainst | null;
  @ApiProperty({ description: 'Story 18-01: the owner ticked a false statement against that side' }) badFaith: boolean;
  @ApiProperty({ type: [DisputeItemDto], description: 'Every line of the order, with the listing’s photo and the copy’s photos today' }) items: DisputeItemDto[];
  @ApiProperty({ type: [DisputeEntryDto] }) entries: DisputeEntryDto[];
  @ApiProperty({ type: DisputeHistoryDto }) history: DisputeHistoryDto;
}
