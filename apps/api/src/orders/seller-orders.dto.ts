import { ApiProperty } from '@nestjs/swagger';
import { DeliveryDelay, HandoverMode, OrderStatus } from '../generated/prisma/enums.js';
import { OrderPickupWindowDto } from './orders.dto.js';

/**
 * One order in « Vos colis » (story 07-06): what the shop needs to sort its work, and no more of the
 * buyer than a first name, an initial and a district (their full name, phone and address are on
 * the parcel's page, story 07-07).
 */
export class SellerOrderRowDto {
  @ApiProperty({ example: 'BNH-2711-0501', pattern: '^BNH-\\d{4}-\\d{4}$' }) ref: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus', description: 'PAID (« À accepter »), ACCEPTED (« À préparer »), READY_FOR_HANDOVER (« À remettre ») or HANDED_OVER (« Remis cette semaine »)' }) status: OrderStatus;
  @ApiProperty({ type: 'integer', example: 2, minimum: 1, description: 'Copies in the order (sum of the quantities)' }) itemCount: number;
  @ApiProperty({ type: [String], example: ['Les Impatientes', 'Petit Pays'] }) titles: string[];
  @ApiProperty({ type: 'array', items: { type: 'string', nullable: true }, example: ['fr', null], description: 'Each title’s language as ordered (story 15-15), in the order of `titles`; null: none was kept' })
  languages: (string | null)[];
  @ApiProperty({ example: 'Joël T.', description: 'The recipient’s first name and the initial of their last name' }) buyer: string;
  @ApiProperty({ type: String, nullable: true, example: 'Nlongkak', description: 'Delivery: the buyer’s district; null for a pickup' }) district: string | null;
  @ApiProperty({ example: 9000, description: '« Pour vous » (story 08-03): what the shop receives of the order, never the reader’s total' }) payoutXaf: number;
  @ApiProperty({ enum: HandoverMode, enumName: 'HandoverMode' }) mode: HandoverMode;
  @ApiProperty({ type: String, nullable: true, example: 'Demain', description: 'Delivery: the delay promised; pickup: the half-day chosen' }) handoverLabel: string | null;
  // The same facts as data (story 16-04): the page words them in its language, the label above only as a fallback.
  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay', nullable: true, description: 'Delivery: the delay promised, as data' }) delay: DeliveryDelay | null;
  @ApiProperty({ type: OrderPickupWindowDto, nullable: true, description: 'Pickup: the half-day chosen, as data' }) pickupWindow: OrderPickupWindowDto | null;
  @ApiProperty({ type: Date, nullable: true, description: 'The shop answers by then (« réponse sous 2 h »): a countdown only, nothing happens after it. Null only for an order not paid through `markPaid`' })
  acceptBy: Date | null;
  @ApiProperty({ type: Date, nullable: true, description: 'When the shop accepted it; null while « À accepter »' }) acceptedAt: Date | null;
  @ApiProperty({ type: Date, nullable: true, description: 'When the shop checked the reader’s code (story 09-01); null until HANDED_OVER' }) handedOverAt: Date | null;
  @ApiProperty({ description: 'A reader’s dispute is open on it (story 09-04): the « Litige » chip' }) disputeOpen: boolean;
}

/** How many orders sit in each lane; the « Colis » count of the seller navigation is `toAccept + toPrepare`. */
export class SellerOrderCountsDto {
  @ApiProperty({ type: 'integer', example: 1, minimum: 0, description: '« À accepter »: paid, not yet accepted' }) toAccept: number;
  @ApiProperty({ type: 'integer', example: 2, minimum: 0, description: '« À préparer »: accepted, not yet ready' }) toPrepare: number;
  @ApiProperty({ type: 'integer', example: 1, minimum: 0, description: '« À remettre » (story 09-01): ready, waiting for the reader’s code' }) toHandOver: number;
  @ApiProperty({ type: 'integer', example: 3, minimum: 0, description: '« Remis cette semaine » (story 09-01): handed over in the last 7 days' }) handedOver: number;
}

/** « Vos colis »: the shop's paid orders by lane, the most urgent first. */
export class SellerOrdersDto {
  @ApiProperty({ type: [SellerOrderRowDto], description: 'PAID, by `acceptBy` (the nearest deadline first)' }) toAccept: SellerOrderRowDto[];
  @ApiProperty({ type: [SellerOrderRowDto], description: 'ACCEPTED, the earliest accepted first' }) toPrepare: SellerOrderRowDto[];
  @ApiProperty({ type: [SellerOrderRowDto], description: 'READY_FOR_HANDOVER (story 09-01), the earliest ready first' }) toHandOver: SellerOrderRowDto[];
  @ApiProperty({ type: [SellerOrderRowDto], description: 'HANDED_OVER in the last 7 days (story 09-01), the latest first' }) handedOver: SellerOrderRowDto[];
  @ApiProperty({ type: SellerOrderCountsDto, description: 'The lanes’ full counts (each list shows at most 100)' }) counts: SellerOrderCountsDto;
  @ApiProperty({ type: Number, example: 2, description: 'The hours a shop has to accept a paid order (`ORDER_ACCEPT_HOURS`), the lane title names them' })
  acceptHours: number;
}
