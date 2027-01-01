import { ApiProperty } from '@nestjs/swagger';

/** A paid order still not handed over after 7 days, its money held (story 08-13): the guichet's row. */
export class LateOrderDto {
  @ApiProperty({ example: 'BNH-1612-0042' }) ref: string;
  @ApiProperty() shopName: string;
  @ApiProperty({ type: String, format: 'date-time' }) paidAt: Date;
  @ApiProperty({ description: 'Whole CFA francs held for the order, from the ledger' }) heldXaf: number;
  @ApiProperty({ description: 'A dispute is open on the order' }) disputeOpen: boolean;
}

export class LateOrderCountDto {
  @ApiProperty({ description: 'Every paid order not handed over after 7 days, its money held' }) total: number;
}

export class LateOrderListDto {
  @ApiProperty({ description: 'Every such order, past the rows sent' }) total: number;
  @ApiProperty({ type: [LateOrderDto], description: 'The oldest payment first, at most 100' }) orders: LateOrderDto[];
}

export const ESCROW_STATES = ['HELD', 'HELD_STOPPED', 'RELEASING', 'HELD_DISPUTE', 'HELD_REFUND', 'RELEASED', 'REFUNDED'] as const;
export type EscrowState = (typeof ESCROW_STATES)[number];

/** Where an order's money stands (story 08-13). No amount: the order says what it cost. */
export class OrderEscrowDto {
  @ApiProperty({ enum: ESCROW_STATES, enumName: 'EscrowState', description: 'HELD_STOPPED: handed over, but releases are off, the amount held is not the expected one, or its time passed more than 1 h ago; RELEASING: its time has passed, the release is under way; HELD_DISPUTE: a dispute is open; HELD_REFUND: a refund is due to the reader, not yet booked' })
  state: EscrowState;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'HELD after the handover only: the money may be released from this time, still ahead' })
  releasesFrom: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'HELD or HELD_STOPPED only: a problem can be reported until this time; null once it cannot' })
  disputeUntil: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'RELEASED or REFUNDED only' })
  closedAt: Date | null;
}

export class OrderEscrowViewDto {
  @ApiProperty({ type: OrderEscrowDto, nullable: true, description: 'null: the platform does not follow this order’s money (not paid, or paid before it did)' })
  escrow: OrderEscrowDto | null;
}
