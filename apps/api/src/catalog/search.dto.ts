import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { BookCondition } from '../generated/prisma/enums.js';
import { StoreSummaryDto } from './book-page.dto.js';
import { CURSOR_MAX_LENGTH, QUERY_MAX_LENGTH, SEARCH_MAX_PAGE, SEARCH_PAGE_SIZE, SUGGEST_AUTHORS, SUGGEST_MIN_LENGTH, SUGGEST_SIZE } from './search-query.js';

export { SEARCH_MAX_PAGE };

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

  @ApiPropertyOptional({
    description: 'The `next` of the previous page: continue right after its last copy (the continued list). Not with `page`.',
    maxLength: CURSOR_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(CURSOR_MAX_LENGTH)
  after?: string;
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
      "The seller's photo of this copy: an uploaded image of the platform's Cloudinary cloud (https://res.cloudinary.com/<cloud>/image/upload/…), or a dev-seed file (/seed/listings/<name>.webp, development only), nothing else; null: the web draws a cover",
    example: '/seed/listings/open-book-apples.webp',
  })
  photoUrl: string | null;
  @ApiProperty({ description: 'Price in whole CFA francs (XAF)', example: 3000 }) priceXaf: number;
}

export class SearchResultsDto {
  @ApiProperty({ description: 'The query as searched: trimmed, spaces collapsed', example: 'Oyono' }) query: string;
  @ApiProperty({ example: 1, description: 'This page\'s number: the one asked for, or the one after the cursor\'s' }) page: number;
  @ApiProperty({ example: SEARCH_PAGE_SIZE }) pageSize: number;
  @ApiProperty({ description: 'Copies in stock that match', example: 38 }) total: number;
  @ApiProperty({ description: 'Distinct books among them', example: 20 }) books: number;
  @ApiProperty({ description: 'Distinct shops among them', example: 9 }) shops: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass as `after` for the page that follows; null on the last page',
  })
  next: string | null;
  @ApiProperty({ type: [SearchItemDto] }) items: SearchItemDto[];
}

/** `GET /v1/search/suggest?q=`. `q` is checked by the controller, so a bad one is `INVALID_QUERY`. */
export class SuggestQueryDto {
  @ApiProperty({
    description: `Title, author or ISBN; trimmed, ${SUGGEST_MIN_LENGTH} to ${QUERY_MAX_LENGTH} characters`,
    minLength: SUGGEST_MIN_LENGTH,
    maxLength: QUERY_MAX_LENGTH,
    example: 'mongo',
  })
  @IsOptional()
  @IsString()
  q?: string;
}

/** An author whose name holds the query, among the copies in stock that match it. */
export class SuggestAuthorDto {
  @ApiProperty({ description: 'As the books spell it', example: 'Mongo Beti' }) name: string;
  @ApiProperty({ description: 'Distinct books of theirs in stock among the matches', example: 9 }) books: number;
  @ApiProperty({ description: 'Distinct shops that have them', example: 5 }) shops: number;
}

/** The live search: the full search's first copies and total, and the matching authors. No facets, no cursor. */
export class SuggestResultsDto {
  @ApiProperty({ description: 'The query as searched: trimmed, spaces collapsed', example: 'mongo' }) query: string;
  @ApiProperty({ description: 'Copies in stock that match: the full search\'s `total`', example: 37 }) total: number;
  @ApiProperty({ type: [SearchItemDto], description: `The first ${SUGGEST_SIZE} copies of the full search, in its order`, maxItems: SUGGEST_SIZE })
  items: SearchItemDto[];
  @ApiProperty({ type: [SuggestAuthorDto], description: `Up to ${SUGGEST_AUTHORS}, most books first`, maxItems: SUGGEST_AUTHORS })
  authors: SuggestAuthorDto[];
}
