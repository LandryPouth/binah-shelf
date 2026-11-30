import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { BookCondition } from '../generated/prisma/enums.js';
import { StoreSummaryDto } from './book-page.dto.js';
import { QUERY_MAX_LENGTH, SEARCH_PAGE_SIZE } from './search-query.js';

/** Far beyond any real catalogue; bounds the OFFSET a request can ask for. */
export const SEARCH_MAX_PAGE = 1000;

/** `GET /v1/search?q=&page=`. `q` is checked by the controller, so a bad one is `INVALID_QUERY`. */
export class SearchQueryDto {
  @ApiProperty({ description: 'Title, author or ISBN; trimmed, 1 to 100 characters', maxLength: QUERY_MAX_LENGTH, example: 'Oyono' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: SEARCH_MAX_PAGE, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SEARCH_MAX_PAGE)
  page?: number;
}

export class SearchBookDto {
  @ApiProperty({ example: 'une-vie-de-boy' }) slug: string;
  @ApiProperty({ example: 'Une vie de boy' }) title: string;
  @ApiProperty({ example: 'Ferdinand Oyono' }) author: string;
}

/** One copy in stock at one shop (rule P5: a result names one shop, never « N boutiques »). */
export class SearchItemDto {
  @ApiProperty({ format: 'uuid', description: 'The listing: `/books/{slug}?listing={listingId}` opens this copy' })
  listingId: string;
  @ApiProperty({ type: SearchBookDto }) book: SearchBookDto;
  @ApiProperty({ type: StoreSummaryDto }) store: StoreSummaryDto;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The seller's photo of this copy: an image-host URL (https://res.cloudinary.com/…) or a dev-seed path (/seed/listings/…), nothing else; null: the web draws a cover",
    example: '/seed/listings/open-book-apples.webp',
  })
  photoUrl: string | null;
  @ApiProperty({ description: 'Price in whole CFA francs (XAF)', example: 3000 }) priceXaf: number;
}

export class SearchResultsDto {
  @ApiProperty({ description: 'The query as searched: trimmed, spaces collapsed', example: 'Oyono' }) query: string;
  @ApiProperty({ example: 1 }) page: number;
  @ApiProperty({ example: SEARCH_PAGE_SIZE }) pageSize: number;
  @ApiProperty({ description: 'Copies in stock that match', example: 38 }) total: number;
  @ApiProperty({ description: 'Distinct books among them', example: 20 }) books: number;
  @ApiProperty({ description: 'Distinct shops among them', example: 9 }) shops: number;
  @ApiProperty({ type: [SearchItemDto] }) items: SearchItemDto[];
}
