import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsString, Length } from 'class-validator';
import { BookCardDto } from '../catalog/public/index.js';
import { City, DeliveryDelay, HandoverMode, OrderStatus } from '../generated/prisma/enums.js';
import { OrderPickupWindowDto } from '../orders/public/index.js';
import { type Taste, TASTES } from './picks.rules.js';

/** The reader's place, for the greeting's eyebrow: their last delivery address, else their last request's city. */
export class HomePlaceDto {
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ type: String, nullable: true, example: 'Bastos', description: 'The district of their last delivery address; null when the city comes from a request' })
  district: string | null;
}

export class HomeGreetingDto {
  @ApiProperty({ example: 'Aïcha', description: "The first word of the account's name" }) firstName: string;
  @ApiProperty({ example: '2026-11-27', description: 'Today in Douala (YYYY-MM-DD): the web words it in the reader’s language' }) today: string;
  @ApiProperty({ type: HomePlaceDto, nullable: true, description: 'Null: no delivery address and no request yet (owner decision 6)' })
  place: HomePlaceDto | null;
}

/** A book of « Pour vous, cette semaine ». */
export class HomePickDto extends BookCardDto {
  @ApiProperty({ minimum: 1, maximum: 100, example: 96, description: 'The share of the reader’s signals the book meets (signals met ÷ signals, owner decision « only if honest »)' })
  matchPercent: number;
}

/** « En route »: the latest paid order not yet handed over. */
export class HomeOrderTileDto {
  @ApiProperty({ example: 'BNH-2611-0042', description: 'For « Suivre → », the order’s page' }) ref: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }) status: OrderStatus;
  @ApiProperty({ example: 'Ville cruelle', description: 'The order’s first book' }) title: string;
  @ApiProperty({ type: String, nullable: true, example: 'en', description: 'Its language as ordered (ISO 639-1, story 15-15); null: none was kept' }) language: string | null;
  @ApiProperty({ example: 0, description: 'How many other books the order holds' }) otherBooks: number;
  @ApiProperty({ example: 'Page 237' }) storeName: string;
  @ApiProperty({ enum: HandoverMode, enumName: 'HandoverMode', description: 'Livraison or Retrait à la boutique; never a carrier' }) mode: HandoverMode;
  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay', nullable: true, description: 'Delivery: the delay as data (12-08); null on a pickup or an old row' })
  delay: DeliveryDelay | null;
  @ApiProperty({ type: String, nullable: true, description: 'Delivery: the delay as frozen in French, shown only when `delay` is null' }) delayLabel: string | null;
  @ApiProperty({ type: OrderPickupWindowDto, nullable: true, description: 'Pickup: the half-day chosen, as data' }) pickupWindow: OrderPickupWindowDto | null;
  @ApiProperty({ type: String, nullable: true, description: 'Pickup: the half-day as frozen in French, shown only when `pickupWindow` is null' }) pickupSlot: string | null;
}

/** « Demande exaucée »: the latest found request. */
export class HomeFoundRequestTileDto {
  @ApiProperty({ example: 'Le Monde s’effondre' }) title: string;
  @ApiProperty({ example: 2, minimum: 1 }) shops: number;
  @ApiProperty({ example: 5500, description: 'The lowest price found, whole CFA francs' }) priceXaf: number;
  @ApiProperty({ type: String, nullable: true, description: 'The book’s page, when the request names a book; else the web opens the reader’s requests' }) bookSlug: string | null;
}

/** « Mon étagère »: the latest price drop not seen yet, and the counts. */
export class HomeShelfTileDto {
  @ApiProperty({ example: 12, minimum: 1 }) count: number;
  @ApiProperty({ example: 1, description: 'Drops not seen yet on /shelf' }) drops: number;
  @ApiProperty({ type: String, nullable: true, example: 'Americanah', description: 'The latest drop’s book; null: no drop, the count alone' }) dropTitle: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'en', description: 'The dropped copy’s language now (ISO 639-1, story 15-15); null: not given, or no drop' }) dropLanguage: string | null;
  @ApiProperty({ type: Number, nullable: true, example: 7500 }) dropPriceXaf: number | null;
}

/** « Dans votre ville ». */
export class HomeCityTileDto {
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ example: 3, minimum: 1, description: 'Approved shops of the city' }) shops: number;
  @ApiProperty({ type: String, nullable: true, example: 'Page 237', description: 'A shop open now by its pickup hours; null: none' }) openShopName: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'page-237' }) openShopSlug: string | null;
}

/** The bento's tiles: each one only with something to say (never an empty tile). */
export class HomeTilesDto {
  @ApiProperty({ type: HomeOrderTileDto, nullable: true }) onItsWay: HomeOrderTileDto | null;
  @ApiProperty({ type: HomeFoundRequestTileDto, nullable: true }) foundRequest: HomeFoundRequestTileDto | null;
  @ApiProperty({ type: HomeShelfTileDto, nullable: true, description: 'Null: nothing on the shelf' }) shelf: HomeShelfTileDto | null;
  @ApiProperty({ type: HomeCityTileDto, nullable: true, description: 'Null: no city, or no shop in it' }) city: HomeCityTileDto | null;
}

export class HomeBookRefDto {
  @ApiProperty({ example: 'les-impatientes' }) slug: string;
  @ApiProperty({ example: 'Les Impatientes' }) title: string;
}

/** « Parce que vous avez aimé <livre> ». */
export class HomeSimilarDto {
  @ApiProperty({ type: HomeBookRefDto, description: 'The reader’s latest bought or kept book' }) because: HomeBookRefDto;
  @ApiProperty({ type: [BookCardDto], maxItems: 5 }) books: BookCardDto[];
}

/** « Vos libraires »: a shop of the reader’s orders or shelf. */
export class HomeShopDto {
  @ApiProperty({ example: 'page-237' }) slug: string;
  @ApiProperty({ example: 'Page 237' }) name: string;
  @ApiProperty({ example: 14, description: 'Its copies in stock published this week (the last 7 days in Douala)' }) arrivals: number;
}

export class ConnectedHomeDto {
  @ApiProperty({ type: HomeGreetingDto }) greeting: HomeGreetingDto;
  @ApiProperty({ example: 12, description: 'Copies on the reader’s shelf (« Mon étagère · 12 »)' }) shelfCount: number;
  @ApiProperty({ type: [HomePickDto], maxItems: 4, description: 'Empty when the reader gave no signal yet (or nothing matches): the web asks for their tastes' })
  picks: HomePickDto[];
  @ApiProperty({ description: 'Whether the reader gave any signal (tastes, shelf, orders, books opened)' }) hasSignals: boolean;
  @ApiProperty({ type: HomeTilesDto }) tiles: HomeTilesDto;
  @ApiProperty({ type: HomeSimilarDto, nullable: true, description: 'Null: no bought or kept book, or nothing like it in stock' }) similar: HomeSimilarDto | null;
  @ApiProperty({ enum: TASTES, enumName: 'ReaderTaste', isArray: true, description: 'The tastes the reader chose' }) tastes: Taste[];
  @ApiProperty({ type: [HomeShopDto], maxItems: 6 }) shops: HomeShopDto[];
}

/** « Vos goûts »: the whole set, replacing the previous one. */
export class PutTastesDto {
  @ApiProperty({ enum: TASTES, enumName: 'ReaderTaste', isArray: true, maxItems: TASTES.length, example: ['ROMANS', 'USED'] })
  @IsArray()
  @ArrayMaxSize(TASTES.length)
  @ArrayUnique()
  @IsIn(TASTES, { each: true })
  tastes: Taste[];
}

export class TastesDto {
  @ApiProperty({ enum: TASTES, enumName: 'ReaderTaste', isArray: true }) tastes: Taste[];
}

/**
 * A signed-in reader opened a book's page. Its slug, not its id: the page knows the slug only (the
 * book page's answer has no id), and a slug is no more private than the page's address.
 */
export class RecordViewDto {
  @ApiProperty({ example: 'les-impatientes', maxLength: 200 })
  @IsString()
  @Length(1, 200)
  bookSlug: string;
}
