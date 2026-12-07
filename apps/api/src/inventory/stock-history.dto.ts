import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { StockMovementType, StockReason } from '../generated/prisma/enums.js';
import { HISTORY_CURSOR_MAX } from './stock-history-cursor.js';

/** `?cursor=`: the `next` of the previous page. */
export class StockHistoryQueryDto {
  @ApiPropertyOptional({ maxLength: HISTORY_CURSOR_MAX, description: 'The `next` of the previous page: the lines right after its last one' })
  @IsOptional()
  @IsString()
  // Its length is the decoder's check: any cursor not of ours is INVALID_CURSOR, a long one included.
  cursor?: string;
}

/** Who made a movement: a live account's name, or only that the account was deleted (« compte supprimé »). */
export class StockAuthorDto {
  @ApiProperty({ description: 'The account was deleted: no name is given' }) deleted: boolean;
  @ApiPropertyOptional({ example: 'Awa Ndzié', description: 'The account\'s name; absent for a deleted account' }) name?: string;
}

/**
 * One line of the history (story 05-03). Codes only: the web words them. `listingId`, not the title:
 * the web names the book from « Mes livres » (`inventory` has no road to `catalog`).
 */
export class StockHistoryLineDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'uuid' }) listingId: string;
  @ApiProperty({ enum: StockMovementType, enumName: 'StockMovementType' }) type: StockMovementType;
  @ApiProperty({ enum: StockReason, enumName: 'StockReason', nullable: true, type: String }) reason: StockReason | null;
  @ApiProperty({ nullable: true, type: String, example: 'couverture déchirée' }) note: string | null;
  @ApiProperty({ example: -1, description: 'The change of the on-hand quantity; 0 for a line that moves only what is held' }) delta: number;
  @ApiProperty({
    example: 0,
    description: 'The change of the held quantity (story 05-02): +n a hold (RESERVATION), −n its release or expiry (RESERVATION_RELEASE) and a sale (SALE); 0 for every other line',
  })
  heldDelta: number;
  @ApiProperty({ example: 0, description: 'The on-hand quantity after it' }) quantityAfter: number;
  @ApiProperty({ type: StockAuthorDto, nullable: true, description: 'Set only on a seller\'s correction or an opening balance; null otherwise (the backfilled opening balances, a hold, a sale: never a buyer\'s name)' })
  author: StockAuthorDto | null;
}

/** A page: 20 lines, newest first, and the cursor of the next page (null on the last). */
export class StockHistoryPageDto {
  @ApiProperty({ type: StockHistoryLineDto, isArray: true }) items: StockHistoryLineDto[];
  @ApiProperty({ type: String, nullable: true, description: 'Pass it as `cursor` for the older lines; null when there are none' }) next: string | null;
}
