import { ApiProperty, OmitType } from '@nestjs/swagger';
import { SearchItemDto } from './search.dto.js';
import { StoreSummaryDto } from './store-summary.dto.js';

/**
 * A copy as a list shows it (06-01's item: book, shop, condition, photo, price), and whether it
 * is still in stock. Its shop is null when the shop is not approved (story 03-01): such a shop
 * is named nowhere public, and its copy is not in stock.
 */
export class ListingCopyDto extends OmitType(SearchItemDto, ['store'] as const) {
  @ApiProperty({
    type: StoreSummaryDto,
    nullable: true,
    description: "The copy's shop; null: the shop is not approved (pending, refused…), never named, and the copy is not in stock",
  })
  store: StoreSummaryDto | null;
  @ApiProperty({
    description:
      'At least one copy left at this shop (rule P3), in an approved shop; false: sold out, or its shop is not approved; the copy still opens its page',
  })
  inStock: boolean;
  @ApiProperty({
    description: 'Its shop withdrew it (story 04-06): « Plus disponible », not in stock, and no page to buy it from; it stays on the reader\'s shelf',
  })
  withdrawn: boolean;
  @ApiProperty({ type: String, nullable: true, example: 'en', description: "The language of the copy's printing, as it is now (ISO 639-1, story 15-15); null: not given" })
  language: string | null;
}
