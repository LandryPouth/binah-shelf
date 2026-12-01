import { ApiProperty } from '@nestjs/swagger';
import { ListingCopyDto } from '../catalog/catalog-copies.dto.js';

/** At most this many kept copies per reader; one more is `SHELF_FULL`. */
export const SHELF_MAX = 500;

/**
 * No field: the shelf routes take nothing but the listing in the path, the reader comes from
 * the session. Any field sent (a `userId` in the query or the body) is refused by the
 * validation pipe (`VALIDATION_FAILED`), never read.
 */
export class NoFieldsDto {}

export class ShelfDto {
  @ApiProperty({ type: [ListingCopyDto], description: 'The reader\'s kept copies, newest first; a sold-out one stays, `inStock: false`, and so does one of a shop no longer approved (`inStock: false`, `store: null`)' })
  items: ListingCopyDto[];
}

/** Whether the reader keeps one copy: the first state of its page's heart (no flash). */
export class KeptDto {
  @ApiProperty({ description: 'This copy is on the reader\'s shelf' })
  kept: boolean;
}
