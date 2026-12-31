import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString, Matches } from 'class-validator';
import { BookCondition, DeliveryDelay, HandoverMode, OrderStatus } from '../generated/prisma/enums.js';
import { OrderPickupWindowDto, OrderTimelineDto } from './orders.dto.js';

/** One book of the parcel (story 07-07): the order's snapshot, the seller's own shelf note, and whether it is in hand. */
export class SellerParcelItemDto {
  @ApiProperty({ format: 'uuid', description: 'The order line, the id `PUT …/items/{itemId}/picked` takes' }) id: string;
  @ApiProperty({ example: 'Les Impatientes' }) title: string;
  @ApiProperty({ type: String, nullable: true, example: 'en', description: "The copy's language as ordered (ISO 639-1, story 15-15); null: none was kept" }) language: string | null;
  @ApiProperty({ example: 'Djaïli Amadou Amal' }) author: string;
  @ApiProperty({ type: String, nullable: true, example: 'Emmanuelle Collas, 2020' }) editionLabel: string | null;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty({ type: 'integer', minimum: 1, example: 1 }) quantity: number;
  @ApiProperty({ example: 4500 }) unitPriceXaf: number;
  @ApiProperty({ type: String, nullable: true }) photoUrl: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'rayon Jeunesse, étagère 2', description: 'The seller’s « Votre référence » of the copy, when it still exists; never shown to a reader' })
  shelfRef: string | null;
  @ApiProperty({ type: Date, nullable: true, description: 'When the shop ticked it as in hand; null: not yet' }) pickedAt: Date | null;
}

/** Who the parcel is for: what the shop needs to reach the buyer and find the place. */
export class SellerParcelBuyerDto {
  @ApiProperty({ example: 'Mireille Tchouta', description: 'The recipient’s full name, as given at checkout' }) name: string;
  @ApiProperty({ type: String, nullable: true, example: 'Etoa-Meki', description: 'Delivery: the buyer’s district; null for a pickup' }) district: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Delivery: the address line' }) addressLine: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'immeuble jaune après la boulangerie', description: 'Delivery: the landmark' }) landmark: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    example: '+237690123456',
    description: 'E.164. Only once the shop has accepted the order (ACCEPTED, READY_FOR_HANDOVER, owner’s decision of 12/12/2026); null before, and on an order with no recipient phone',
  })
  phone: string | null;
  @ApiProperty({ type: 'integer', minimum: 1, example: 4, description: '« 4e commande chez vous »: this buyer’s paid orders at this shop up to this one' }) nthOrder: number;
}

/** « L’argent »: the order's amounts and the rate copied at payment; the page computes the commission and « Pour vous » with `@binah/shared`. */
export class SellerParcelMoneyDto {
  @ApiProperty({ example: 11800 }) booksXaf: number;
  @ApiProperty({ example: 2000, description: 'The delivery fee, 0 for a pickup; no commission on it (rule A1)' }) deliveryFeeXaf: number;
  @ApiProperty({ type: Number, nullable: true, example: 1000, description: 'Basis points, copied at payment (rule A2); null only on an order not paid through `markPaid`' })
  commissionRateBps: number | null;
  @ApiProperty({ type: Number, nullable: true, example: 1180, description: 'The commission on the books at the copied rate, rounded half up; null when the rate is' })
  commissionXaf: number | null;
  @ApiProperty({ type: Number, nullable: true, example: 12620, description: '« Pour vous, après la remise »: books less commission plus the delivery fee; null when the rate is' })
  payoutXaf: number | null;
}

/** The parcel's page (story 07-07): where it stands, the books, the buyer, the money. */
export class SellerParcelDto {
  @ApiProperty({ example: 'BNH-2611-0469', pattern: '^BNH-\\d{4}-\\d{4}$' }) ref: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus', description: 'PAID, ACCEPTED, READY_FOR_HANDOVER or HANDED_OVER' }) status: OrderStatus;
  @ApiProperty({ enum: HandoverMode, enumName: 'HandoverMode' }) mode: HandoverMode;
  @ApiProperty({ example: 'Page 237', description: 'The shop’s name as the order froze it (story 11-08: « ici Page 237 » in the WhatsApp message)' }) shopName: string;
  @ApiProperty({ type: 'integer', minimum: 1, example: 3, description: 'Copies in the order (sum of the quantities)' }) itemCount: number;
  @ApiProperty({ type: String, nullable: true, example: 'Demain', description: 'Delivery: the delay promised; pickup: the half-day chosen' }) handoverLabel: string | null;
  // The same facts as data (story 16-04, as 12-08 did for the reader): the page writes them in its own
  // language, and shows the French label above only when these are null (an old label never read).
  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay', nullable: true, description: 'Delivery: the delay promised, as data' }) delay: DeliveryDelay | null;
  @ApiProperty({ type: OrderPickupWindowDto, nullable: true, description: 'Pickup: the half-day chosen, as data' }) pickupWindow: OrderPickupWindowDto | null;
  @ApiProperty({ type: String, nullable: true, description: 'Pickup: the shop’s address as the order froze it' }) pickupAddress: string | null;
  @ApiProperty({ type: Date, nullable: true }) paidAt: Date | null;
  @ApiProperty({ type: Date, nullable: true, description: 'The answer deadline while PAID' }) acceptBy: Date | null;
  @ApiProperty({ type: Date, nullable: true }) acceptedAt: Date | null;
  @ApiProperty({ type: Date, nullable: true, description: 'When « Colis prêt » was tapped' }) readyAt: Date | null;
  @ApiProperty({ type: Date, nullable: true, description: 'When the shop checked the reader’s code (story 09-01), or the owner confirmed the handover (story 09-03); null until HANDED_OVER' }) handedOverAt: Date | null;
  @ApiProperty({ description: 'The owner confirmed the handover by hand (story 09-03): « Remise confirmée par Binah Shelf »' }) handedOverByAdmin: boolean;
  @ApiProperty({ description: 'The code is blocked after 3 locks (story 09-03): « Le client doit demander un nouveau code. » until the reader renews it. Never the code' }) handoverBlocked: boolean;
  @ApiProperty({ type: OrderTimelineDto, description: 'The order’s timeline, the same as the reader’s (story 09-02)' }) timeline: OrderTimelineDto;
  @ApiProperty({ type: [SellerParcelItemDto] }) items: SellerParcelItemDto[];
  @ApiProperty({ type: SellerParcelBuyerDto }) buyer: SellerParcelBuyerDto;
  @ApiProperty({ type: SellerParcelMoneyDto }) money: SellerParcelMoneyDto;
}

/** « Valider la remise » (story 09-01): the 4 digits the reader gives, leading zeros kept. */
export class HandOverDto {
  @ApiProperty({ example: '0427', pattern: '^[0-9]{4}$', description: 'The reader’s handover code, exactly four digits' })
  @IsString()
  @Matches(/^[0-9]{4}$/)
  code: string;
}

/** Ticks or unticks one book of the parcel. */
export class PickItemDto {
  @ApiProperty({ example: true, description: 'true: in hand; false: not yet' }) @IsBoolean() picked: boolean;
}
