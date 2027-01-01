import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, Matches, ValidateIf } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { City, StoreActivityType, StoreStatus } from '../generated/prisma/enums.js';
import { ShopApplicationDto } from './shop-application.dto.js';

/** Same bounds as `SHOP_REVIEW_RULES` of packages/shared (shop-rules.spec.ts checks they agree). */
export const REVIEW_REASON_MIN = 10;
export const REVIEW_REASON_MAX = 500;

/** What the team checked by a call or a visit (`SHOP_CHECKS` of packages/shared, the same list). */
export const ShopCheck = { IDENTITY: 'IDENTITY', RCCM: 'RCCM', STAND_PHOTO: 'STAND_PHOTO' } as const;
export type ShopCheck = (typeof ShopCheck)[keyof typeof ShopCheck];

/** The decisions an application's history shows, and the owner's reopening after a refusal. */
export const ShopDecision = {
  APPROVED: 'APPROVED',
  REFUSED: 'REFUSED',
  CHANGES_REQUESTED: 'CHANGES_REQUESTED',
  REOPENED: 'REOPENED',
  /** A check ticked (`check` says which); the history keeps the ticks of every round. */
  CHECK_SEEN: 'CHECK_SEEN',
  CHECK_CLEARED: 'CHECK_CLEARED',
} as const;
export type ShopDecision = (typeof ShopDecision)[keyof typeof ShopDecision];

/** Trimmed, inner spaces and line breaks collapsed: the reason is one paragraph of plain text. */
const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** No control or format character (zero-width, bidi override) once tidied: `SHOP_TEXT_FORBIDDEN`'s complement. */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** `GET /v1/admin/shop-applications?status=`: PENDING when absent. */
export class ShopApplicationsQueryDto {
  @ApiPropertyOptional({ enum: StoreStatus, enumName: 'StoreStatus', default: StoreStatus.PENDING })
  @IsOptional()
  @IsEnum(StoreStatus)
  status?: StoreStatus;
}

/** `POST …/approve`: an optional note, kept in the journal (story 03-04). */
export class ApproveShopDto {
  @ApiPropertyOptional({ maxLength: REVIEW_REASON_MAX, example: 'Boutique vue sur place le 2 décembre.' })
  @ValidateIf((_: object, value: unknown) => value !== undefined)
  @Transform(tidy)
  @IsString()
  @CharLength(0, REVIEW_REASON_MAX)
  @Matches(PLAIN_TEXT)
  note?: string;

  @ApiPropertyOptional({ maxLength: 500, description: 'The applicant’s name as the desk shows it, compared as sent: the approval records it for payouts (story 08-05)' })
  @ValidateIf((_: object, value: unknown) => value !== undefined)
  @IsString()
  @CharLength(0, 500)
  ownerName?: string;
}

/** `POST …/refuse`: the reason the owner reads, required. */
export class RefuseShopDto {
  @ApiProperty({ minLength: REVIEW_REASON_MIN, maxLength: REVIEW_REASON_MAX, example: 'Le numéro ne répond pas et le RCCM est illisible.' })
  @Transform(tidy)
  @IsString()
  @CharLength(REVIEW_REASON_MIN, REVIEW_REASON_MAX)
  @Matches(PLAIN_TEXT)
  reason: string;
}

/** `POST …/request-changes`: what the owner must change, required. */
export class RequestShopChangesDto {
  @ApiProperty({ minLength: REVIEW_REASON_MIN, maxLength: REVIEW_REASON_MAX, example: 'Précisez le repère : quelle pharmacie ?' })
  @Transform(tidy)
  @IsString()
  @CharLength(REVIEW_REASON_MIN, REVIEW_REASON_MAX)
  @Matches(PLAIN_TEXT)
  note: string;
}

/** `PUT …/checks/{check}`: ticked (seen) or unticked. */
export class SetShopCheckDto {
  @ApiProperty({ example: true }) @IsBoolean() seen: boolean;
}

export class ApplicantDto {
  @ApiProperty({ example: 'Aïcha Bello' }) name: string;
}

/** A shop application as the admin desk sees it: the shop, its status, who asked and when. */
export class ReviewedShopDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'page-neuve' }) slug: string;
  @ApiProperty({ example: 'Page Neuve' }) name: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ example: 'Bastos' }) district: string;
  @ApiProperty({ enum: StoreStatus, enumName: 'StoreStatus' }) status: StoreStatus;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) submittedAt: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) reviewedAt: string | null;
  @ApiProperty({ type: ApplicantDto }) owner: ApplicantDto;
}

/** One check of the row's line: seen or not yet. */
export class ShopCheckStateDto {
  @ApiProperty({ enum: Object.values(ShopCheck), enumName: 'ShopCheck' }) check: ShopCheck;
  @ApiProperty() seen: boolean;
}

/** A row of the guichet: the application, what kind of shop, what is checked, and whose it is. */
export class QueuedShopDto extends ReviewedShopDto {
  @ApiProperty({ enum: StoreActivityType, enumName: 'StoreActivityType', nullable: true }) activityType: StoreActivityType | null;
  /** The checks that apply to its kind, in `SHOP_CHECKS` order. */
  @ApiProperty({ type: [ShopCheckStateDto] }) checks: ShopCheckStateDto[];
  @ApiProperty({ description: 'Its owner verified the shop’s number by a WhatsApp code (story 03-02); false once the account is deleted.' })
  phoneVerified: boolean;
  @ApiProperty({ description: 'The admin’s own application: another admin decides it (décidé par l’humain le 02/12).' })
  ownedByYou: boolean;
  @ApiProperty({ description: 'The owner deleted their account: « Compte supprimé », only « Refuser » is offered.' })
  ownerDeleted: boolean;
}

export class ShopApplicationListDto {
  /** Oldest first; at most `SHOP_QUEUE_MAX`. */
  @ApiProperty({ type: [QueuedShopDto] }) items: QueuedShopDto[];
}

/** A check with who ticked it and when (null while unticked). */
export class ShopCheckDto extends ShopCheckStateDto {
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) seenAt: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'Mireille' }) seenBy: string | null;
}

export class ShopChecksDto {
  @ApiProperty({ type: [ShopCheckDto] }) checks: ShopCheckDto[];
}

/** One line of the application's history, from the journal. */
export class ShopDecisionDto {
  @ApiProperty({ enum: Object.values(ShopDecision), enumName: 'ShopDecision' }) decision: ShopDecision;
  @ApiProperty({ type: String, format: 'date-time' }) at: string;
  @ApiProperty({ type: String, nullable: true, example: 'Mireille', description: 'Who decided (the owner, for a reopening); null for the platform itself (a deleted account).' })
  by: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The reason or note, plain text.' }) reason: string | null;
  @ApiProperty({ enum: Object.values(ShopCheck), enumName: 'ShopCheck', nullable: true, description: 'The check of a CHECK_SEEN or CHECK_CLEARED line.' })
  check: ShopCheck | null;
}

/** The note of the last refusal or change request, kept once the owner sends again (story 03-03). */
export class PreviousNoteDto {
  @ApiProperty() note: string;
  @ApiProperty({ type: String, format: 'date-time' }) at: string;
}

export class ApplicantDetailDto extends ApplicantDto {
  @ApiProperty({ type: String, nullable: true, description: 'Null once the account is deleted. Admin only.' }) email: string | null;
  @ApiProperty() deleted: boolean;
}

/** `GET /v1/admin/shop-applications/{id}`: every field of the application (03-03), and what the desk adds. */
export class ShopApplicationDetailDto extends ShopApplicationDto {
  @ApiProperty({ type: ApplicantDetailDto }) owner: ApplicantDetailDto;
  @ApiProperty({ type: String, nullable: true, example: '+237699124021', description: 'The shop’s number, in full. Admin only.' })
  phone: string | null;
  @ApiProperty() ownedByYou: boolean;
  @ApiProperty({ description: 'As in the queue: its owner verified this number by a WhatsApp code.' }) phoneVerified: boolean;
  /** The ticks of the current round only: a send after a change request or a reopening starts with none (décidé par l'humain le 02/12). */
  @ApiProperty({ type: [ShopCheckDto] }) checks: ShopCheckDto[];
  /** Oldest first. */
  @ApiProperty({ type: [ShopDecisionDto] }) history: ShopDecisionDto[];
  @ApiProperty({ type: PreviousNoteDto, nullable: true }) previousNote: PreviousNoteDto | null;
}
