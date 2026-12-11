import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
import { ListingCopyDto, StoreSummaryDto } from '../catalog/public/index.js';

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

/** One line: the copy as a list shows it, how many, and how many are available now. */
export class CartLineDto {
  @ApiProperty({ type: ListingCopyDto }) copy: ListingCopyDto;
  @ApiProperty({ minimum: 1, maximum: CART_LINE_MAX }) quantity: number;
  @ApiProperty({ minimum: 0, description: 'On hand − held now (story 05-02): the order holds them only when it is created' }) available: number;
}

/** The reader's cart (story 07-01): one shop's copies (rule S5), at their current prices. */
export class CartDto {
  @ApiProperty({ type: StoreSummaryDto, nullable: true, description: 'The shop of every line; null: the cart is empty, or its shop is no longer approved' }) store: StoreSummaryDto | null;
  @ApiProperty({ type: [CartLineDto], description: 'Oldest line first' }) items: CartLineDto[];
  @ApiProperty({ description: 'Σ current price × quantity of the lines still available (available > 0), whole CFA francs (XAF), computed by the API', example: 13000 }) booksXaf: number;
}
