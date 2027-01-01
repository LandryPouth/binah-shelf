import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsBoolean, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { PaymentOperator, PayoutNumberReview, PayoutNumberStatus } from '../generated/prisma/enums.js';
import { PASSWORD_MAX } from '../identity/public/index.js';

export const PAYOUT_REASON_MIN = 10;
export const PAYOUT_REASON_MAX = 500;

/** Trimmed, inner spaces and line breaks collapsed: the reason is one paragraph of plain text. */
const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** No control or format character (zero-width, bidi override) once tidied. */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** Where the number on its way stands: its code, the holder check, the shop's answer, the admin, the 72 h. */
export const PAYOUT_STEPS = ['CODE', 'HOLDER_CHECK', 'CONFIRM', 'REVIEW', 'SCHEDULED'] as const;
export type PayoutStep = (typeof PAYOUT_STEPS)[number];

export class SubmitPayoutNumberDto {
  @ApiProperty({ example: '6 77 12 34 56', maxLength: 32 })
  @IsString()
  @Length(1, 32)
  phone!: string;

  @ApiProperty({ required: false, minLength: 1, maxLength: PASSWORD_MAX, description: 'The account’s password; an account without one leaves it out' })
  @IsOptional()
  @IsString()
  @Length(1, PASSWORD_MAX)
  current?: string;
}

export class PayoutCodeDto {
  @ApiProperty({ example: '471905', pattern: '^[0-9]{6}$' })
  @IsString()
  @Matches(/^[0-9]{6}$/)
  code!: string;
}

export class PayoutAnswerDto {
  @ApiProperty({ description: 'true: « Oui, c’est mon compte »; false: « Non »' })
  @IsBoolean()
  confirm!: boolean;
}

export class ActivePayoutNumberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: PaymentOperator, enumName: 'PayoutOperator' }) operator!: PaymentOperator;
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked!: string;
  @ApiProperty({ type: String, nullable: true }) holderName!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'date-time', description: 'When the holder’s name was read' }) checkedAt!: string | null;
  @ApiProperty({ format: 'date-time' }) activeFrom!: string;
}

export class PendingPayoutNumberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: PAYOUT_STEPS, enumName: 'PayoutStep' }) step!: PayoutStep;
  @ApiProperty({ enum: PaymentOperator, enumName: 'PayoutOperator' }) operator!: PaymentOperator;
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Once read; the shop answers it at CONFIRM' }) holderName!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'date-time', description: 'SCHEDULED: when it takes over' }) activeFrom!: string | null;
}

export class RefusedPayoutNumberDto {
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({ format: 'date-time' }) decidedAt!: string;
  @ApiProperty({ description: 'The admin blocked a number that was paid or about to be' }) blocked!: boolean;
}

export class BlockedPayoutNumberDto {
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({ format: 'date-time' }) decidedAt!: string;
}

export class ConfirmedPayoutNoticeDto {
  @ApiProperty({ description: 'It takes over from an earlier number' }) change!: boolean;
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked!: string;
  @ApiProperty({ format: 'date-time' }) confirmedAt!: string;
  @ApiProperty({ format: 'date-time' }) activeFrom!: string;
  @ApiProperty({ type: String, nullable: true, format: 'date-time', description: 'When the admin blocked it: nothing is paid to it' }) blockedAt!: string | null;
}

/** The shop's own payout number. Every number is masked. */
export class PayoutNumberViewDto {
  @ApiProperty({ type: ActivePayoutNumberDto, nullable: true, description: 'The number paid now' }) active!: ActivePayoutNumberDto | null;
  @ApiProperty({ type: PendingPayoutNumberDto, nullable: true, description: 'The number on its way' }) pending!: PendingPayoutNumberDto | null;
  @ApiProperty({ type: RefusedPayoutNumberDto, nullable: true, description: 'The last number typed, when the admin refused it' }) refused!: RefusedPayoutNumberDto | null;
  @ApiProperty({ type: [BlockedPayoutNumberDto], description: 'The blocks of the last 30 days, and the latest older one while no number is paid; a number confirmed again since its block is left out. Latest first, at most 20: the shop reads each reason' }) blockedNumbers!: BlockedPayoutNumberDto[];
  @ApiProperty({ type: ConfirmedPayoutNoticeDto, nullable: true, description: 'The last number approved or blocked, for 7 days: said on the seller’s pages' }) notice!: ConfirmedPayoutNoticeDto | null;
  @ApiProperty({ description: 'False while the shop is not approved: only the cancel is left' }) canEdit!: boolean;
  @ApiProperty({ description: 'False while no operator can be asked for a holder’s name' }) holderCheckOpen!: boolean;
}

/** Why a number waits for the admin, as they read it: the stored reasons, and « no name recorded ». */
export const PAYOUT_REVIEW_REASONS = [...Object.values(PayoutNumberReview), 'NAME_UNRECORDED'] as const;
export type PayoutReviewReason = (typeof PAYOUT_REVIEW_REASONS)[number];

export class OwnerPayoutNumberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() storeName!: string;
  @ApiProperty({ type: String, nullable: true, description: 'The account of the shop’s owner; null once deleted' }) ownerName!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The owner’s name when the shop was approved; null when none was recorded' }) approvedName!: string | null;
  @ApiProperty({ description: 'The account’s name is not the one recorded at approval' }) nameChanged!: boolean;
  @ApiProperty({ enum: PaymentOperator, enumName: 'PayoutOperator' }) operator!: PaymentOperator;
  @ApiProperty({ example: '+237677123421', description: 'Whole: the admin calls it' }) phone!: string;
  @ApiProperty({ type: String, nullable: true }) holderName!: string | null;
  @ApiProperty({ enum: PAYOUT_REVIEW_REASONS, enumName: 'PayoutReviewReason' }) reason!: PayoutReviewReason;
  @ApiProperty({ description: 'It would take over from an earlier number, 72 h after a confirmation' }) change!: boolean;
  @ApiProperty({ type: String, nullable: true, example: '+237 6•• •• •• 21' }) currentPhoneMasked!: string | null;
  @ApiProperty({ format: 'date-time' }) askedAt!: string;
}

export class OwnerPayoutNumberListDto {
  @ApiProperty({ type: [OwnerPayoutNumberDto] }) items!: OwnerPayoutNumberDto[];
}

export class DecidePayoutNumberDto {
  @ApiProperty({ description: 'true: this number may be paid; false: refused' })
  @IsBoolean()
  confirm!: boolean;

  @ApiProperty({ minLength: PAYOUT_REASON_MIN, maxLength: PAYOUT_REASON_MAX, example: 'Appel à la boutique : le numéro est bien celui de la propriétaire.' })
  @Transform(tidy)
  @IsString()
  @CharLength(PAYOUT_REASON_MIN, PAYOUT_REASON_MAX)
  @Matches(PLAIN_TEXT, { message: '$property must not hold a hidden character' })
  reason!: string;
}

export class BlockPayoutNumberDto {
  @ApiProperty({ minLength: PAYOUT_REASON_MIN, maxLength: PAYOUT_REASON_MAX, example: 'La boutique a appelé : ce numéro n’est pas le sien.' })
  @Transform(tidy)
  @IsString()
  @CharLength(PAYOUT_REASON_MIN, PAYOUT_REASON_MAX)
  @Matches(PLAIN_TEXT, { message: '$property must not hold a hidden character' })
  reason!: string;
}

/** The most shops one read of the numbers to block names: a page of « Toutes les boutiques » is smaller. */
export const PAYABLE_SHOPS_MAX = 100;

export class PayablePayoutNumbersQueryDto {
  @ApiProperty({ type: [String], format: 'uuid', maxItems: PAYABLE_SHOPS_MAX })
  // One id alone arrives as a string.
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? [value] : value))
  @ArrayMaxSize(PAYABLE_SHOPS_MAX)
  @IsUUID(undefined, { each: true })
  storeId!: string[];
}

export class PayablePayoutNumberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) storeId!: string;
  @ApiProperty({ enum: ['ACTIVE', 'SCHEDULED'], enumName: 'PayablePayoutStatus', description: 'Paid now, or about to be (72 h)' }) status!: 'ACTIVE' | 'SCHEDULED';
  @ApiProperty({ enum: PaymentOperator, enumName: 'PayoutOperator' }) operator!: PaymentOperator;
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked!: string;
  @ApiProperty({ type: String, nullable: true }) holderName!: string | null;
  @ApiProperty({ format: 'date-time' }) activeFrom!: string;
}

export class PayablePayoutNumberListDto {
  @ApiProperty({ type: [PayablePayoutNumberDto] }) items!: PayablePayoutNumberDto[];
}

export class DecidedPayoutNumberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: PayoutNumberStatus, enumName: 'PayoutNumberStatus' }) status!: PayoutNumberStatus;
}
