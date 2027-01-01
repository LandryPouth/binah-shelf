import { ApiProperty } from '@nestjs/swagger';
import type { PayoutState } from './payout-rule.js';

const STATES: PayoutState[] = ['SENDING', 'WAITING', 'CHECKING', 'SUSPENDED', 'OWING', 'BELOW_MIN', 'NUMBER_REFUSED', 'NO_NUMBER', 'NUMBER_LATER', 'NUMBER_PENDING', 'PAUSED', 'PLANNED'];

export class LastPayoutDto {
  @ApiProperty({ description: 'What the payout was for, in F' }) amountXaf!: number;
  @ApiProperty({ description: 'What was sent, in F; the rest is available again' }) paidXaf!: number;
  @ApiProperty({ enum: ['PAID', 'FAILED'] }) status!: 'PAID' | 'FAILED';
  @ApiProperty({ type: String, format: 'date-time' }) at!: string;
}

export class NextPayoutDto {
  @ApiProperty({ description: 'What the shop has available, in F; negative: what it owes' }) availableXaf!: number;
  @ApiProperty({ enum: STATES, description: 'Why money leaves next, or why none does' }) state!: PayoutState;
  @ApiProperty({ type: Number, nullable: true, description: 'SENDING, WAITING, CHECKING: the payout under way; PLANNED: the most that leaves next, a busy day may send a part' }) amountXaf!: number | null;
  @ApiProperty({ description: 'Of the payout under way, what the provider confirmed already sent, in F; else 0' }) sentXaf!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'PLANNED: the 10:00 of the passes it may leave at, already past while today’s passes run; NUMBER_LATER: when the number may be paid' }) at!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Always masked' }) numberMasked!: string | null;
  @ApiProperty({ type: LastPayoutDto, nullable: true }) last!: LastPayoutDto | null;
}
