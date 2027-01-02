import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Matches, ValidateIf } from 'class-validator';
import { CharLength } from '../../common/validation/char-length.js';
import { PayoutStatus, ProviderOperationState } from '../../generated/prisma/enums.js';

export const DESK_REASON_MIN = 10;
export const DESK_REASON_MAX = 300;
/** A page of the list. */
export const DESK_PAGE = 20;
export const PAYOUT_LIST_STATES = ['attention', 'all'] as const;
export type PayoutListState = (typeof PAYOUT_LIST_STATES)[number];
export const PAYOUT_ACTIONS = ['resume', 'cancel', 'clearNumber'] as const;
export type PayoutAction = (typeof PAYOUT_ACTIONS)[number];

/** Trimmed, inner spaces and line breaks collapsed: the reason is one paragraph of plain text. */
const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** No control, format or lone surrogate character (one could hide in the journal). */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}\p{Cs}]*$/u;

/** Every action of the desk: why, kept by the journal. Nothing else is taken: no amount, no number. */
export class DeskReasonDto {
  @ApiProperty({ minLength: DESK_REASON_MIN, maxLength: DESK_REASON_MAX, example: 'Numéro vérifié au téléphone avec la boutique.' })
  @Transform(tidy)
  @IsString()
  @CharLength(DESK_REASON_MIN, DESK_REASON_MAX)
  @Matches(PLAIN_TEXT, { message: '$property must not hold a hidden character' })
  reason!: string;
}

export class RestartMoneyOutDto extends DeskReasonDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'The stop the page showed (`stopId`): no other is lifted' })
  @ValidateIf((body: RestartMoneyOutDto) => body.stopId !== null)
  @IsUUID()
  stopId!: string | null;
}

export class PayoutListQueryDto {
  @ApiPropertyOptional({ enum: PAYOUT_LIST_STATES, default: 'attention', description: '`attention`: held, unknown, and a refused number still blocking its shop' })
  @IsOptional()
  @IsIn(PAYOUT_LIST_STATES)
  state?: PayoutListState;

  @ApiPropertyOptional({ description: 'The `nextCursor` of the page before' })
  @IsOptional()
  @IsString()
  cursor?: string;
}

export class MoneyOutQueuedDto {
  @ApiProperty({ description: 'The transfers waiting, payouts and refunds alike' }) count!: number;
  @ApiProperty({ description: 'What of them was not paid yet, whole CFA francs' }) amountXaf!: number;
}

export class LaterStopDto {
  @ApiProperty({ description: 'A cause journaled since the last restart' }) code!: string;
  @ApiProperty({ type: String, format: 'date-time' }) at!: string;
}

export class MoneyOutDto {
  @ApiProperty({ description: '`MONEY_OUT`: off, nothing leaves whatever the gate says' }) enabled!: boolean;
  @ApiProperty() stopped!: boolean;
  @ApiProperty({ type: String, nullable: true }) stopCode!: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) stopId!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) stoppedAt!: string | null;
  @ApiProperty({ type: LaterStopDto, nullable: true, description: '`RESTORE` only, which stays on screen: the latest other cause journaled since the last restart' }) laterStop!: LaterStopDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: '`DAILY_LIMIT` only: before then, a restart stops again at once' }) roomAt!: string | null;
  @ApiProperty({ type: MoneyOutQueuedDto }) queued!: MoneyOutQueuedDto;
  @ApiProperty({ description: 'The most that may leave in 24 h (`MONEY_OUT_DAILY_MAX_XAF`)' }) dailyMaxXaf!: number;
}

export class PayoutPartDto {
  @ApiProperty() amountXaf!: number;
  @ApiProperty({ enum: ProviderOperationState, enumName: 'PayoutPartState' }) state!: ProviderOperationState;
  @ApiProperty({ type: String, format: 'date-time' }) at!: string;
}

export class DeskPayoutDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() shopName!: string;
  @ApiProperty({ type: String, format: 'date', description: 'Its day in Douala' }) day!: string;
  @ApiProperty() amountXaf!: number;
  @ApiProperty({ description: 'What MMGate confirmed as paid so far' }) sentXaf!: number;
  @ApiProperty({ example: '+237 6•• •• •• 21' }) numberMasked!: string;
  @ApiProperty({ enum: PayoutStatus, enumName: 'DeskPayoutStatus' }) status!: PayoutStatus;
  @ApiProperty({ type: String, nullable: true, description: 'Why it is held or failed' }) reason!: string | null;
  @ApiProperty({ enum: PAYOUT_ACTIONS, enumName: 'DeskPayoutAction', isArray: true, description: 'What the desk may do now; the API checks again' }) actions!: PayoutAction[];
  @ApiProperty({ description: 'Held, and the shop cannot be paid on this number now (« Relancer » is not offered); or refused (`REFUSED`), and the shop cannot be paid on any number now' }) notPayable!: boolean;
  @ApiProperty({ description: 'Held, and what is left is above the whole 24 h limit: « Relancer » is not offered' }) overDailyMax!: boolean;
  @ApiProperty({ description: 'Held, and what is left does not fit in the 24 h now: « Relancer » is not offered, it would stop every send' }) noRoom!: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: '`noRoom` only: from when it fits, if nothing else is queued; null when no time alone frees it' }) roomAt!: string | null;
  @ApiProperty({ description: 'Queued, and nothing of it leaves now: the gate stopped or `MONEY_OUT` off' }) waiting!: boolean;
  @ApiProperty({ type: [PayoutPartDto], description: 'Each call to MMGate, oldest first' }) parts!: PayoutPartDto[];
}

export class DeskPayoutListDto {
  @ApiProperty({ type: [DeskPayoutDto], description: 'Newest first, 20 a page' }) items!: DeskPayoutDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
  @ApiProperty({ description: 'How many need a decision, whatever the filter' }) attentionCount!: number;
}
