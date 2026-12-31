import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';
import { ListingCopyDto } from '../catalog/catalog-copies.dto.js';

/** At most this many kept copies per reader; one more is `SHELF_FULL`. */
export const SHELF_MAX = 500;

/**
 * No field: the shelf routes take nothing but the listing in the path, the reader comes from
 * the session. Any field sent (a `userId` in the query or the body) is refused by the
 * validation pipe (`VALIDATION_FAILED`), never read.
 */
export class NoFieldsDto {}

/** A kept copy (story 06-06), with its price drop not seen yet (story 11-06). */
export class ShelfItemDto extends ListingCopyDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 9000,
    description:
      'The price it dropped from (« Prix en baisse », struck through), until the reader has opened their shelf once since (`POST /shelf/price-drops/seen`); null: no drop to show',
  })
  priceDropFromXaf: number | null;
}

/** The drops the reader's shelf showed (story 11-06): only those are marked seen. */
export class SeeDropsDto {
  @ApiProperty({ type: [String], format: 'uuid', maxItems: SHELF_MAX, description: 'The kept copies whose « Prix en baisse » the shelf showed' })
  @IsArray()
  @ArrayMaxSize(SHELF_MAX)
  @IsUUID('all', { each: true })
  listingIds: string[];
}

export class ShelfDto {
  @ApiProperty({ type: [ShelfItemDto], description: 'The reader\'s kept copies, newest first; a sold-out one stays, `inStock: false`, and so does one of a shop no longer approved (`inStock: false`, `store: null`)' })
  items: ShelfItemDto[];
}

/** A drop the reader has not seen on their shelf yet (story 11-06), for the connected home (11-07). */
export type ShelfDropDto = { listingId: string; title: string; language: string | null; fromXaf: number; priceXaf: number };

