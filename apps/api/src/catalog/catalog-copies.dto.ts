import { ApiProperty } from '@nestjs/swagger';
import { SearchItemDto } from './search.dto.js';

/** A copy as a list shows it (06-01's item: book, shop, condition, photo, price), and whether it is still in stock. */
export class ListingCopyDto extends SearchItemDto {
  @ApiProperty({ description: 'At least one copy left at this shop (rule P3); false: sold out, the copy still opens its page' })
  inStock: boolean;
}
