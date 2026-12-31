import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { BookCondition, City, DeliveryDelay, HandoverMode, OrderStatus } from '../generated/prisma/enums.js';
import { ORDER_CURSOR_MAX } from './order-cursor.js';
import { ORDER_TABS, type OrderTab } from './order-tabs.js';
import { TIMELINE_STEPS, type TimelineEndStatus, type TimelineStepKey, type TimelineStepState } from './order-timeline.js';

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
  @ApiProperty({ type: String, nullable: true, example: 'en', description: "The copy's language as ordered (ISO 639-1, story 15-15); null: none was kept" }) language: string | null;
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

/** How the reader reaches the shop (story 11-08): its WhatsApp number, from « Accepter » on. */
export class OrderContactDto {
  @ApiProperty({ example: '237699123456', pattern: '^\\d{8,15}$', description: 'The shop’s number, digits only (no `+`): `https://wa.me/<whatsapp>`' })
  whatsapp: string;
}

/** One step of an order's life (story 07-05): from which status to which, and when. Never who. */
export class OrderHistoryDto {
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus', nullable: true, description: 'Null for the order’s creation' }) from: OrderStatus | null;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }) to: OrderStatus;
  @ApiProperty() at: Date;
}

/** One step of an order's timeline (story 09-02): « Payée · Acceptée · Prête · Remise ». */
export class OrderTimelineStepDto {
  @ApiProperty({ enum: TIMELINE_STEPS, enumName: 'OrderTimelineStepKey' }) key: TimelineStepKey;
  @ApiProperty({ enum: ['done', 'current', 'upcoming'], enumName: 'OrderTimelineStepState', description: '`current`: where the order stands (none once handed over); `upcoming`: not reached, shown muted' })
  state: TimelineStepState;
  @ApiProperty({ type: Date, nullable: true, description: 'When the step was reached; null while upcoming, or on an order older than its column' }) at: Date | null;
}

/** How an order ended without being bought (story 09-02): only ever before payment. */
export class OrderTimelineEndDto {
  @ApiProperty({ enum: ['CANCELLED', 'PAYMENT_EXPIRED'], enumName: 'OrderTimelineEndStatus' }) status: TimelineEndStatus;
  @ApiProperty({ type: Date, nullable: true }) at: Date | null;
}

/**
 * The order's timeline (story 09-02, board Suivi): its four steps with their moments, or, for an
 * order cancelled or expired, its end and no step. The same on the reader's and the shop's page.
 */
export class OrderTimelineDto {
  @ApiProperty({ type: [OrderTimelineStepDto], description: 'Paid, accepted, ready, handed over; empty when the order ended unpaid' }) steps: OrderTimelineStepDto[];
  @ApiProperty({ type: OrderTimelineEndDto, nullable: true }) end: OrderTimelineEndDto | null;
}

/** A reader's order (story 07-01: created awaiting payment; story 07-04: with its handover; 07-05: its history). */
export class OrderDto {
  @ApiProperty({ example: 'BNH-0712-0001', pattern: '^BNH-\\d{4}-\\d{4}$' }) ref: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }) status: OrderStatus;
  @ApiProperty({ enum: HandoverMode, enumName: 'HandoverMode' }) mode: HandoverMode;
  @ApiProperty({ type: OrderShopDto }) store: OrderShopDto;
  @ApiProperty({ type: [OrderItemDto] }) items: OrderItemDto[];
  @ApiProperty({ example: 13000 }) booksXaf: number;
  @ApiProperty({ example: 0 }) deliveryFeeXaf: number;
  @ApiProperty({ example: 1690, description: '« Frais de service » this reader pays (story 08-03), as computed when the order was placed; 0 on an order of before' }) serviceFeeXaf: number;
  @ApiProperty({ example: 14690, description: '`booksXaf + deliveryFeeXaf + serviceFeeXaf`: what the reader pays' }) totalXaf: number;
  @ApiProperty({ description: 'The copies are held until then, unless paid (15 minutes after the order)' }) holdExpiresAt: Date;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: OrderHandoverDto, nullable: true, description: 'Null for an order of story 07-01 (collected at the shop, no snapshot)' }) handover: OrderHandoverDto | null;
  @ApiProperty({ type: [OrderHistoryDto], description: 'Its statuses, oldest first (story 07-05)' }) history: OrderHistoryDto[];
  @ApiProperty({
    type: OrderContactDto,
    nullable: true,
    description: 'The shop’s WhatsApp (story 11-08): only once it accepted the order (`ACCEPTED`, `READY_FOR_HANDOVER`) and while it is approved with a phone; null otherwise',
  })
  contact: OrderContactDto | null;
  @ApiProperty({
    type: String,
    nullable: true,
    pattern: '^[0-9]{4}$',
    example: '0427',
    description: 'The 4-digit code the reader gives at handover (story 09-01): only on the reader’s own order while READY_FOR_HANDOVER; null before and after. Never on a seller or admin route',
  })
  handoverCode: string | null;
  @ApiProperty({ type: Number, nullable: true, minimum: 0, maximum: 3, description: 'New codes the reader may still ask (story 09-03): only while READY_FOR_HANDOVER; null before and after' })
  handoverCodeRenewalsLeft: number | null;
  @ApiProperty({ description: 'The shop’s wrong codes blocked this code (story 09-03): the reader asks a new one. False unless READY_FOR_HANDOVER' })
  handoverBlocked: boolean;
  @ApiProperty({ type: Date, nullable: true, description: 'When the shop checked the code (story 09-01), or the owner confirmed the handover (story 09-03); null until HANDED_OVER' }) handedOverAt: Date | null;
  @ApiProperty({ description: 'The owner confirmed the handover by hand (story 09-03): « Remise confirmée par Binah Shelf »' }) handedOverByAdmin: boolean;
  @ApiProperty({ type: OrderTimelineDto }) timeline: OrderTimelineDto;
}

/** `?status=&cursor=` of « Mes commandes » (story 07-05). */
export class OrderListQueryDto {
  @ApiPropertyOptional({ enum: Object.keys(ORDER_TABS), default: 'all', description: 'The tab: `active` (unpaid, paid, in preparation, ready), `received` (epic 09: none yet), `all`' })
  @IsOptional()
  @IsIn(Object.keys(ORDER_TABS))
  status?: OrderTab;

  @ApiPropertyOptional({ maxLength: ORDER_CURSOR_MAX, description: 'The `nextCursor` of the previous page' })
  @IsOptional()
  @IsString()
  // Its length is the decoder's check: any cursor not of ours is INVALID_CURSOR.
  cursor?: string;
}

/** A book's cover as a row draws it: its photo, or a cover drawn from its title. */
export class OrderCoverDto {
  @ApiProperty({ example: 'Les Impatientes' }) title: string;
  @ApiProperty({ example: 'Djaïli Amadou Amal' }) author: string;
  @ApiProperty({ type: String, nullable: true }) photoUrl: string | null;
}

/** One row of « Mes commandes »: enough to recognise the order, the rest is on its page. */
export class OrderSummaryDto {
  @ApiProperty({ example: 'BNH-2611-0482' }) ref: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }) status: OrderStatus;
  @ApiProperty({ enum: HandoverMode, enumName: 'HandoverMode' }) mode: HandoverMode;
  @ApiProperty({ type: OrderShopDto }) store: OrderShopDto;
  @ApiProperty({ type: [String], example: ['Les Impatientes', 'Petit Pays'], description: 'Its books’ titles, as bought' }) titles: string[];
  @ApiProperty({ type: 'array', items: { type: 'string', nullable: true }, example: ['fr', null], description: 'Each title’s language as ordered (story 15-15), in the order of `titles`; null: none was kept' })
  languages: (string | null)[];
  @ApiProperty({ type: [OrderCoverDto], description: 'Up to 3 covers' }) covers: OrderCoverDto[];
  @ApiProperty({ example: 3, description: 'How many copies' }) count: number;
  @ApiProperty({ example: 14000 }) totalXaf: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() holdExpiresAt: Date;
}

/** How many orders each tab holds. */
export class OrderCountsDto {
  @ApiProperty() all: number;
  @ApiProperty() active: number;
  @ApiProperty() received: number;
}

/** A page of « Mes commandes »: 20 orders, newest first, the tabs' counts and when the first order was placed. */
export class OrderListDto {
  @ApiProperty({ type: [OrderSummaryDto] }) items: OrderSummaryDto[];
  @ApiProperty({ type: String, nullable: true, description: 'Pass it as `cursor` for the older orders; null when there are none' }) nextCursor: string | null;
  @ApiProperty({ type: OrderCountsDto }) counts: OrderCountsDto;
  @ApiProperty({ type: Date, nullable: true, description: 'When the reader’s first order was placed (« 7 commandes depuis mars »); null without any' }) since: Date | null;
}

/** A line « Remettre dans le panier » put back. */
export class RestoredLineDto {
  @ApiProperty({ format: 'uuid' }) listingId: string;
  @ApiProperty({ minimum: 1 }) quantity: number;
}

/** A copy of the order no longer available. */
export class UnavailableLineDto {
  /** Null when the copy was deleted since the order: the line is still named by its title. */
  @ApiProperty({ format: 'uuid', type: String, nullable: true }) listingId: string | null;
  @ApiProperty({ example: 'Petit Pays' }) title: string;
  @ApiProperty({ type: String, nullable: true, example: 'en', description: "The copy's language as ordered (ISO 639-1, story 15-15); null: none was kept" }) language: string | null;
}

/** What « Remettre dans le panier » did (story 07-05). */
export class BackToCartDto {
  @ApiProperty({ type: [RestoredLineDto] }) added: RestoredLineDto[];
  @ApiProperty({ type: [UnavailableLineDto] }) unavailable: UnavailableLineDto[];
}
