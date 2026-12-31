import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { CopyStoreDto, ListingCopyDto } from '../catalog/public/index.js';

/** At most this many copies of one line (CHECK CartItem_quantity_range). */
export const CART_LINE_MAX = 99;

/**
 * No field: `GET /v1/cart` takes nothing, the reader comes from the session. Any field sent (a
 * `userId` in the query) is refused by the validation pipe (`VALIDATION_FAILED`), never read.
 */
export class NoFieldsDto {}

/** `PUT /v1/cart/items/{listingId}`: how many of the copy the line holds (set, not added). */
export class PutCartItemDto {
  @ApiProperty({ minimum: 1, maximum: CART_LINE_MAX, example: 1 })
  @IsInt()
  @Min(1)
  @Max(CART_LINE_MAX)
  quantity: number;
}

/** At most this many « Aussi chez » copies (story 07-02, board Panier). */
export const CART_SUGGESTIONS_MAX = 4;

/**
 * `PUT /v1/cart/items/{listingId}?replace=true` (story 07-02): a cart of another shop is emptied
 * and the copy added, in one transaction (the conflict drawer's « Vider le panier et ajouter ce
 * livre »). Only `true` or `false`; absent is `false`. Any other field is refused.
 */
export class PutCartItemQueryDto {
  @ApiProperty({ required: false, enum: ['true', 'false'], description: 'true: empty a cart of another shop first, in the same transaction' })
  @IsOptional()
  @IsIn(['true', 'false'])
  replace?: 'true' | 'false';
}

/**
 * What the line can be ordered as (story 07-02), computed by the API from available stock:
 * `OK`; `LOW`, more asked than available (still some); `SOLD_OUT`, none available; `WITHDRAWN`,
 * its seller withdrew it or its shop is no longer approved. « Passer la commande » waits for
 * every line to be `OK`.
 */
export enum CartLineState {
  OK = 'OK',
  LOW = 'LOW',
  SOLD_OUT = 'SOLD_OUT',
  WITHDRAWN = 'WITHDRAWN',
}

/** One line: the copy as a list shows it, how many, how many are available now, and what it can be ordered as. */
export class CartLineDto {
  @ApiProperty({ type: ListingCopyDto }) copy: ListingCopyDto;
  @ApiProperty({ minimum: 1, maximum: CART_LINE_MAX }) quantity: number;
  @ApiProperty({ minimum: 0, description: 'On hand − held now (story 05-02): the order holds them only when it is created; 0 when withdrawn' }) available: number;
  @ApiProperty({ enum: CartLineState, enumName: 'CartLineState' }) state: CartLineState;
}

/** The reader's cart (stories 07-01, 07-02): one shop's copies (rule S5), at their current prices. */
export class CartDto {
  @ApiProperty({ type: CopyStoreDto, nullable: true, description: 'The shop of every line, with its city; null: the cart is empty, or its shop is no longer approved' }) store: CopyStoreDto | null;
  @ApiProperty({ type: [CartLineDto], description: 'Oldest line first' }) items: CartLineDto[];
  @ApiProperty({ description: 'Σ current price × quantity of the lines still available (available > 0), whole CFA francs (XAF), computed by the API', example: 13000 }) booksXaf: number;
  @ApiProperty({ minimum: 0, description: '« Frais de service » the reader pays on those books at the rates of now (story 08-03), whole CFA francs: what `POST /v1/orders` sends back as `serviceFeeXaf`', example: 1690 }) serviceFeeXaf: number;
  @ApiProperty({ minimum: 0, description: '`booksXaf + serviceFeeXaf`: the total before delivery', example: 14690 }) totalBeforeDeliveryXaf: number;
  @ApiProperty({ minimum: 0, description: 'Copies in the cart (Σ quantity): the navigation\'s bag count', example: 2 }) count: number;
  @ApiProperty({
    type: [ListingCopyDto],
    description: `« Aussi chez »: at most ${CART_SUGGESTIONS_MAX} other copies in stock of the cart's shop, none already in the cart, cheapest first then the newest; empty with no approved shop`,
  })
  suggestions: ListingCopyDto[];
}

/** `GET /v1/cart/count`: the navigation's bag count alone (story 07-02). */
export class CartCountDto {
  @ApiProperty({ minimum: 0, description: 'Copies in the cart (Σ quantity)', example: 2 }) count: number;
}
