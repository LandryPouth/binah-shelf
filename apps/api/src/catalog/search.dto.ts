import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { BookCondition, City, Rayon } from '../generated/prisma/enums.js';
import { PRICE_MAX, SEARCH_SORTS, STORE_FACET_LIMIT, STORE_MAX_LENGTH, STORE_SLUG } from './search-filters.js';
import { EditionLabelDto } from './edition-label.dto.js';
import { StoreSummaryDto } from './store-summary.dto.js';
import { CURSOR_MAX_LENGTH, QUERY_MAX_LENGTH, SEARCH_MAX_PAGE, SEARCH_PAGE_SIZE, SUGGEST_AUTHORS, SUGGEST_MIN_LENGTH, SUGGEST_SIZE } from './search-query.js';

export { SEARCH_MAX_PAGE };

/**
 * `GET /v1/search?q=&page=` and the filters of story 06-02. `q` is checked by the controller,
 * so a bad one is `INVALID_QUERY`; the filters by `readSearchFilters`, so a bad one is
 * `INVALID_FILTER` (declared here untyped: a repeated or bracketed field reaches that check
 * as it came, instead of being coerced).
 */
export class SearchQueryDto {
  @ApiPropertyOptional({
    description: 'Title, author, publisher or ISBN; trimmed, 1 to 100 characters. Optional only when a filter is set.',
    maxLength: QUERY_MAX_LENGTH,
    example: 'Oyono',
  })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: Rayon, enumName: 'Rayon', description: 'One rayon' })
  @IsOptional()
  rayon?: unknown;

  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'string', enum: Object.values(BookCondition) },
    description: 'Any of these conditions; repeat the field (`condition=NEW&condition=GOOD`)',
  })
  @IsOptional()
  condition?: unknown;

  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: PRICE_MAX, description: 'Whole CFA francs; at most `priceMax`' })
  @IsOptional()
  priceMin?: unknown;

  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: PRICE_MAX, description: 'Whole CFA francs' })
  @IsOptional()
  priceMax?: unknown;

  @ApiPropertyOptional({ type: String, pattern: '^[a-z]{2}$', description: 'ISO 639-1', example: 'en' })
  @IsOptional()
  language?: unknown;

  @ApiPropertyOptional({ enum: City, enumName: 'City' })
  @IsOptional()
  city?: unknown;

  @ApiPropertyOptional({ type: String, maxLength: STORE_MAX_LENGTH, pattern: STORE_SLUG.source, description: "A shop's slug; an unknown one leaves no result" })
  @IsOptional()
  store?: unknown;

  @ApiPropertyOptional({ enum: SEARCH_SORTS, enumName: 'SearchSort', default: 'relevance' })
  @IsOptional()
  sort?: unknown;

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
  @ApiPropertyOptional({
    type: EditionLabelDto,
    description:
      "Only in an ISBN search: this copy is of another edition of the work than the ISBN's (listed after the ISBN's own copies, « Autres éditions de ce livre »); its edition, to label it",
  })
  edition?: EditionLabelDto;
}

/** One value of a facet and the copies it would leave, the other filters applied. */
export class SearchFacetCountDto {
  @ApiProperty({ example: 'NEW' }) value: string;
  @ApiProperty({ example: 14 }) count: number;
}

export class SearchFacetStoreDto {
  @ApiProperty({ example: 'page-237' }) slug: string;
  @ApiProperty({ example: 'Page 237' }) name: string;
  @ApiProperty({ example: 3 }) count: number;
}

export class SearchPriceRangeDto {
  @ApiProperty({ example: 1000 }) min: number;
  @ApiProperty({ example: 6500 }) max: number;
}

/**
 * For each filter family, what each value would leave with the OTHER filters applied (a
 * value at 0 is listed, not hidden). Rayons, conditions and cities: every value, in their
 * fixed order. Languages and shops: those of the copies the words match, most copies first,
 * plus the one selected. The price range: of the copies every filter but the price leaves.
 */
export class SearchFacetsDto {
  @ApiProperty({ type: [SearchFacetCountDto] }) rayons: SearchFacetCountDto[];
  @ApiProperty({ type: [SearchFacetCountDto] }) conditions: SearchFacetCountDto[];
  @ApiProperty({ type: [SearchFacetCountDto] }) languages: SearchFacetCountDto[];
  @ApiProperty({ type: [SearchFacetCountDto] }) cities: SearchFacetCountDto[];
  @ApiProperty({
    type: [SearchFacetStoreDto],
    description: `At most ${STORE_FACET_LIMIT} shops, the most copies first, plus the chosen one (\`store\`) even when it is not among them`,
  })
  stores: SearchFacetStoreDto[];
  @ApiProperty({ description: 'How many shops have a copy the words match, listed or not: more than `stores` lists when it is capped', example: 8 })
  storesTotal: number;
  @ApiProperty({ type: SearchPriceRangeDto, nullable: true, description: 'null when nothing is left' }) price: SearchPriceRangeDto | null;
}

export class SearchResultsDto {
  @ApiProperty({ type: String, nullable: true, description: 'The query as searched: trimmed, spaces collapsed; null for a filter alone', example: 'Oyono' })
  query: string | null;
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
  @ApiProperty({ type: SearchFacetsDto, nullable: true, description: 'For an address (a page number); null on a continued page (`after`)' })
  facets: SearchFacetsDto | null;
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
