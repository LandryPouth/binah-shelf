import { ApiProperty } from '@nestjs/swagger';
import { Rayon } from '../generated/prisma/enums.js';
import { BookCardDto } from './search.dto.js';

const BADGES = ['MUCH_ASKED', 'NEW', 'MANY_SHOPS'] as const;

/** A book card of the idle search page (story 16-03): the ordinary card and its one badge. */
export class DiscoverBookDto extends BookCardDto {
  @ApiProperty({
    enum: BADGES,
    enumName: 'DiscoverBadge',
    nullable: true,
    description:
      'One at most, by precedence: `MUCH_ASKED` (≥ 2 distinct buyers of paid orders in 30 days), `NEW` (first public copy within 14 days), `MANY_SHOPS` (in stock at ≥ 2 shops, `shopsCount` says how many); null when no signal holds',
  })
  badge: (typeof BADGES)[number] | null;
}

export class DiscoverRayonDto {
  @ApiProperty({ enum: Rayon, enumName: 'Rayon' }) rayon: Rayon;
  @ApiProperty({ type: () => [DiscoverBookDto], description: 'At most 6, by shops in stock, then the most recent arrival' })
  books: DiscoverBookDto[];
}

/** The idle search page's shelves (story 16-03): counts only, never who bought. */
export class DiscoverDto {
  @ApiProperty({
    type: () => [DiscoverBookDto],
    description: '« Les plus demandés »: at most 12 books in stock, by distinct buyers over 30 days, then shops in stock, then the newest first copy',
  })
  popular: DiscoverBookDto[];
  @ApiProperty({ type: () => [DiscoverRayonDto], description: 'One shelf per rayon with books in stock, in the chips’ order' })
  rayons: DiscoverRayonDto[];
}
