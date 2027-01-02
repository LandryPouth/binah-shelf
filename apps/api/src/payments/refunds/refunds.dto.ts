import { ApiProperty } from '@nestjs/swagger';
import { RefundCause } from '../../generated/prisma/enums.js';

export const REFUND_STATES = ['IN_PROGRESS', 'REFUNDED'] as const;
export type RefundState = (typeof REFUND_STATES)[number];

/** One sum given back on an order (story 08-07). Never a number, a reason nor an operator's code. */
export class OrderRefundDto {
  @ApiProperty({ description: 'Whole CFA francs' }) amountXaf: number;

  @ApiProperty({ type: [String], description: 'The refunded books’ titles, as the order kept them; none for a payment given back whole (late, twice, suspended shop)' })
  books: string[];

  @ApiProperty({ description: 'Nothing of the order, or of that payment, is left' }) whole: boolean;

  @ApiProperty({ enum: Object.values(RefundCause), enumName: 'RefundCause' }) cause: RefundCause;

  @ApiProperty({ enum: REFUND_STATES, enumName: 'RefundState', description: 'IN_PROGRESS covers a refund waiting or refused too: the money is owed and followed' })
  state: RefundState;

  @ApiProperty({ type: String, format: 'date-time', description: 'When it was sent once REFUNDED, else when it was decided' }) at: Date;
}

export class OrderRefundsDto {
  @ApiProperty({ type: [OrderRefundDto], description: 'The oldest first' }) refunds: OrderRefundDto[];
}

export class SellerOrderRefundsDto extends OrderRefundsDto {
  @ApiProperty({ type: Number, nullable: true, description: 'Whole CFA francs the shop still receives for the order; null when nothing was refunded from it' })
  shopReceivesXaf: number | null;
}
