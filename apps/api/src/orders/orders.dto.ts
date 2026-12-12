import { ApiProperty } from '@nestjs/swagger';
import { BookCondition, City, DeliveryDelay, HandoverMode, OrderStatus } from '../generated/prisma/enums.js';

/**
 * No field: `GET /v1/orders/{ref}` takes nothing but the ref, the buyer comes from the session.
 * Any field sent (a `userId` in the query) is refused by the validation pipe, never read.
 */
export class NoFieldsDto {}

/** One line of an order: the snapshot of what was bought (§10.2), never the copy read back. */
export class OrderItemDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'The copy; null once its shop deleted it' }) listingId: string | null;
  @ApiProperty({ minimum: 1 }) quantity: number;
  @ApiProperty({ description: 'The price paid per copy, whole CFA francs (XAF)', example: 6500 }) unitPriceXaf: number;
  @ApiProperty({ example: 'Les Impatientes' }) title: string;
  @ApiProperty({ example: 'Djaïli Amadou Amal' }) author: string;
  @ApiProperty({ type: String, nullable: true, example: 'Emmanuelle Collas · broché · 2020' }) editionLabel: string | null;
  @ApiProperty({ type: String, nullable: true }) isbn: string | null;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty({ type: String, nullable: true, description: 'Under the rules of `SearchItemDto.photoUrl`; null: the web draws a cover' }) photoUrl: string | null;
}

/** The shop of an order: its name and district as they were when ordering, and where to collect it now. */
export class OrderShopDto {
  @ApiProperty({ example: 'page-237' }) slug: string;
  @ApiProperty({ example: 'Page 237' }) name: string;
  @ApiProperty({ example: 'Bastos' }) district: string;
  @ApiProperty({ type: String, nullable: true, description: 'Its address and landmark as its seller writes them today (« Retrait à la boutique »)' })
  address: string | null;
}

/** A pickup half-day as data (story 12-08). */
export class OrderPickupWindowDto {
  @ApiProperty({ example: '2026-12-12', description: 'The day, in Douala' }) day: string;
  @ApiProperty({ example: 6, minimum: 1, maximum: 7, description: 'ISO weekday of `day` (1 = Monday)' }) weekday: number;
  @ApiProperty({ example: 540, description: 'Start, minutes since midnight' }) from: number;
  @ApiProperty({ example: 720, description: 'End, minutes since midnight' }) to: number;
}

/** How the order is handed over, as frozen at the checkout (story 07-04): the reader's own data. */
export class OrderHandoverDto {
  @ApiProperty({ type: String, nullable: true, example: 'Bastos, Nlongkak', description: 'Delivery: the zone' }) zoneLabel: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'Demain', description: 'Delivery: the delay promised' }) delayLabel: string | null;
  @ApiProperty({ example: 'Aïcha N.' }) recipientName: string;
  @ApiProperty({ example: '+237690123456' }) recipientPhone: string;
  @ApiProperty({ type: String, nullable: true, example: 'Bastos' }) district: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'Rue 1.839, portail bleu' }) addressLine: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'après la pharmacie' }) landmark: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'Rue 1.839, Bastos · en face de la pharmacie', description: 'Pickup: the shop’s address then' }) pickupAddress: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'Samedi 12 déc. · 9 h – 12 h', description: 'Pickup: the half-day chosen' }) pickupSlot: string | null;
  // The same facts as data (story 12-08): the web writes them in the page's language, and shows
  // the French labels above only when these are null (an old label the migration could not read).
  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay', nullable: true, description: 'Delivery: the delay promised, as data' }) delay: DeliveryDelay | null;
  @ApiProperty({ enum: City, enumName: 'City', nullable: true, description: 'Delivery: the city whose rest the zone covered; null for a zone of named districts' }) restOfCity: City | null;
  @ApiProperty({ type: OrderPickupWindowDto, nullable: true, description: 'Pickup: the half-day chosen, as data' }) pickupWindow: OrderPickupWindowDto | null;
}

/** A reader's order (story 07-01: created awaiting payment; story 07-04: with its handover). */
export class OrderDto {
  @ApiProperty({ example: 'BNH-0712-0001', pattern: '^BNH-\\d{4}-\\d{4}$' }) ref: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }) status: OrderStatus;
  @ApiProperty({ enum: HandoverMode, enumName: 'HandoverMode' }) mode: HandoverMode;
  @ApiProperty({ type: OrderShopDto }) store: OrderShopDto;
  @ApiProperty({ type: [OrderItemDto] }) items: OrderItemDto[];
  @ApiProperty({ example: 13000 }) booksXaf: number;
  @ApiProperty({ example: 0 }) deliveryFeeXaf: number;
  @ApiProperty({ example: 13000 }) totalXaf: number;
  @ApiProperty({ description: 'The copies are held until then, unless paid (15 minutes after the order)' }) holdExpiresAt: Date;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: OrderHandoverDto, nullable: true, description: 'Null for an order of story 07-01 (collected at the shop, no snapshot)' }) handover: OrderHandoverDto | null;
}
