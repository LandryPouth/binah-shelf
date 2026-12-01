import { ApiProperty } from '@nestjs/swagger';
import { SearchItemDto } from './search.dto.js';

/** A book of the hero shelf: its page (`/books/{slug}`) opens its default copy. */
export class HomeBookDto {
  @ApiProperty({ example: 'les-impatientes' }) slug: string;
  @ApiProperty({ example: 'Les Impatientes' }) title: string;
  @ApiProperty({ example: 'Djaïli Amadou Amal' }) author: string;
}

/** « Arrivés cette semaine », or « Derniers arrivés » when the week has fewer than 4 copies. */
export class HomeArrivalsDto {
  @ApiProperty({
    description:
      'True: every item was published in the last 7 days (Africa/Douala calendar days, today included) and there are at least 4. False: the most recent copies, whatever their week',
  })
  thisWeek: boolean;
  @ApiProperty({
    type: [SearchItemDto],
    description: 'Copies in stock, one per book (its newest copy), newest first, at most 12',
  })
  items: SearchItemDto[];
}

/** A shop with at least one copy in stock. */
export class HomeStoreDto {
  @ApiProperty({ example: 'page-237' }) slug: string;
  @ApiProperty({ example: 'Page 237' }) name: string;
  @ApiProperty({ example: 'Bastos' }) district: string;
  @ApiProperty({ description: 'Copies in stock at this shop (always ≥ 1)', example: 12 })
  inStock: number;
}

/** `GET /v1/home`: the public home's data in one call. No user data. */
export class HomeDto {
  @ApiProperty({
    type: [HomeBookDto],
    description:
      'Up to 6 books in stock, the day’s mix (Africa/Douala calendar day): at most 2 per shop while other shops can fill the shelf, titles in stock at several shops first, then those with a photo, the rest in a turn that changes each day',
  })
  shelf: HomeBookDto[];
  @ApiProperty({ type: HomeArrivalsDto }) arrivals: HomeArrivalsDto;
  @ApiProperty({
    type: SearchItemDto,
    nullable: true,
    description: 'A used copy in stock (one with a photo first), the example of « Le principe »; null when there is none',
  })
  example: SearchItemDto | null;
  @ApiProperty({
    type: [HomeStoreDto],
    description: 'Up to 6 shops with copies in stock, in a turn that changes each Africa/Douala calendar day (not always the biggest)',
  })
  stores: HomeStoreDto[];
}
