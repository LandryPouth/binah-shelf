import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { BookCondition, City, Rayon } from '../generated/prisma/enums.js';
import { PRICE_MAX, SEARCH_SORTS, STORE_FACET_LIMIT, STORE_MAX_LENGTH, STORE_SLUG } from './search-filters.js';
import { StoreSummaryDto } from './store-summary.dto.js';
import { CURSOR_MAX_LENGTH, QUERY_MAX_LENGTH, SEARCH_MAX_PAGE, SEARCH_PAGE_SIZE, SUGGEST_AUTHORS, SUGGEST_MIN_LENGTH, SUGGEST_SIZE } from './search-query.js';

export { SEARCH_MAX_PAGE };

/** The reader's page languages (story 15-03), as the web's locales. */
export const PAGE_LANGUAGES = ['fr', 'en'] as const;
export type PageLanguage = (typeof PAGE_LANGUAGES)[number];

/** `?lang=` of a list of books outside the search (story 15-14): the home, the idle shelves, « Pour vous ». Without it, French. */
export class PageLangQueryDto {
  @ApiPropertyOptional({ enum: PAGE_LANGUAGES, description: "The reader's page language (story 15-14): the titles and covers of its language. Without it, French." })
  @IsOptional()
  @IsIn(PAGE_LANGUAGES)
  lang?: PageLanguage;
}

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

  @ApiPropertyOptional({ enum: PAGE_LANGUAGES, description: "The reader's page language (story 15-03): at an equal match, its books come first. Never a filter." })
  @IsOptional()
  @IsIn(PAGE_LANGUAGES)
  lang?: PageLanguage;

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
    description: 'The `next` of the previous page: continue right after its last book (the continued list). Not with `page`.',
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

/**
 * One copy in stock at one shop, naming it: the home's « Le principe » example, a shop's copies
 * (`GET /v1/search/copies`), and (as `ListingCopyDto`) the reader's shelf.
 */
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
      "The copy's picture: its main photo (story 15-02: the one its seller chose, else its first), else its edition's cover when its seller kept it (story 15-01); an uploaded image of the platform's Cloudinary cloud (https://res.cloudinary.com/<cloud>/image/upload/…), or a dev-seed file (/seed/listings/<name>.webp, development only), nothing else; null: the web draws a cover",
    example: '/seed/listings/open-book-apples.webp',
  })
  photoUrl: string | null;
  @ApiProperty({
    description: "Whether `photoUrl` is the edition's cover its seller kept (story 15-01, review P2-4), not a photo of the copy: the web then says nothing of a copy's photo",
  })
  photoIsCover: boolean;
  @ApiProperty({ description: 'Price in whole CFA francs (XAF)', example: 3000 }) priceXaf: number;
}

/**
 * One book (the work, every edition) as a card: « 3 boutiques · dès 2 500 F » (story 04-10,
 * décidé par le propriétaire le 05/12/2026: one card per book). Counted over the copies in
 * stock the list kept (in a search: the words and every active filter). `/books/{slug}` opens
 * the book with every offer.
 */
/** Another title of a book, in the language it was published under (story 15-03). */
export class MatchedAliasDto {
  @ApiProperty({ example: 'Houseboy' }) title: string;
  @ApiProperty({ pattern: '^[a-z]{2}$', description: 'ISO 639-1', example: 'en' }) language: string;
}

export class BookCardDto {
  @ApiProperty({ example: 'ville-cruelle' }) slug: string;
  @ApiProperty({ example: 'Ville cruelle' }) title: string;
  @ApiProperty({ example: 'Eza Boto' }) author: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The card's picture (story 15-01): the edition cover of the cheapest counted copy whose edition has one (then the oldest), else the main photo (story 15-02) of the cheapest counted copy, under the rules of `SearchItemDto.photoUrl`; null: neither, the web draws a cover",
    example: '/seed/listings/open-book-apples.webp',
  })
  photoUrl: string | null;
  @ApiProperty({
    description:
      "Whether `photoUrl` is the edition's cover (story 15-01), not a photo of a copy: the web then says nothing of a copy's photo",
    example: false,
  })
  photoIsCover: boolean;
  @ApiProperty({ minimum: 1, description: 'Distinct shops with a copy counted', example: 3 }) shopsCount: number;
  @ApiProperty({ description: 'The lowest price of the copies counted, whole CFA francs (XAF)', example: 2500 }) minPriceXaf: number;
  @ApiProperty({
    type: () => MatchedAliasDto,
    nullable: true,
    description: "The book's other title the words matched, in another language than the book's (story 15-03), or the other title of a book that has two (story 15-12); null when the title shown says why it was found",
  })
  matchedAlias: MatchedAliasDto | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'ISO 639-1, the language of the title shown (story 15-12): a card names its only language when it is another; null: not given',
    example: 'fr',
  })
  titleLanguage: string | null;
  @ApiProperty({
    type: [String],
    description:
      "The languages (ISO 639-1) of the copies counted (story 15-11: one card per book, all its printings): the page's first, then by code",
    example: ['fr', 'en'],
  })
  languages: string[];
}

/** One value of a facet and the books it would leave, the other filters applied. */
export class SearchFacetCountDto {
  @ApiProperty({ example: 'NEW' }) value: string;
  @ApiProperty({ example: 14 }) count: number;
}

export class SearchFacetStoreDto {
  @ApiProperty({ example: 'page-237' }) slug: string;
  @ApiProperty({ example: 'Page 237' }) name: string;
  @ApiProperty({ description: 'Books', example: 3 }) count: number;
}

export class SearchPriceRangeDto {
  @ApiProperty({ example: 1000 }) min: number;
  @ApiProperty({ example: 6500 }) max: number;
}

/**
 * For each filter family, how many books each value would leave with the OTHER filters
 * applied (story 04-10: books, not copies; a value at 0 is listed, not hidden). Rayons,
 * conditions and cities: every value, in their fixed order. Languages and shops: those of the
 * copies the words match, most books first, plus the one selected. The price range: of the
 * copies every filter but the price leaves.
 */
export class SearchFacetsDto {
  @ApiProperty({ type: [SearchFacetCountDto] }) rayons: SearchFacetCountDto[];
  @ApiProperty({ type: [SearchFacetCountDto] }) conditions: SearchFacetCountDto[];
  @ApiProperty({ type: [SearchFacetCountDto] }) languages: SearchFacetCountDto[];
  @ApiProperty({ type: [SearchFacetCountDto] }) cities: SearchFacetCountDto[];
  @ApiProperty({
    type: [SearchFacetStoreDto],
    description: `At most ${STORE_FACET_LIMIT} shops, the most books first, plus the chosen one (\`store\`) even when it is not among them`,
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
  @ApiProperty({ description: 'Books with a copy in stock that matches the words and every filter', example: 20 }) total: number;
  @ApiProperty({ description: 'Distinct shops among those copies', example: 9 }) shops: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass as `after` for the page that follows; null on the last page',
  })
  next: string | null;
  @ApiProperty({ type: [BookCardDto], description: 'One per book, in the sort order (every order ends on the book id)' }) items: BookCardDto[];
  @ApiProperty({ type: SearchFacetsDto, nullable: true, description: 'For an address (a page number); null on a continued page (`after`)' })
  facets: SearchFacetsDto | null;
}

/**
 * `GET /v1/search/copies`: a shop's copies (story 04-10: the search shows one card per book, a
 * shop's page keeps one card per copy, each opening its own offer). The search's words, filters,
 * orders, pages and cursors, the `store` filter required; no facets.
 */
export class CopyResultsDto {
  @ApiProperty({ type: String, nullable: true, description: 'The query as searched: trimmed, spaces collapsed; null for the shop alone', example: 'Oyono' })
  query: string | null;
  @ApiProperty({ example: 1, description: 'This page\'s number: the one asked for, or the one after the cursor\'s' }) page: number;
  @ApiProperty({ example: SEARCH_PAGE_SIZE }) pageSize: number;
  @ApiProperty({ description: 'Copies in stock that match the words and every filter', example: 14 }) total: number;
  @ApiProperty({ type: String, nullable: true, description: 'Pass as `after` for the page that follows; null on the last page' })
  next: string | null;
  @ApiProperty({ type: [SearchItemDto], description: 'One per copy, in the sort order (every order ends on the listing id)' }) items: SearchItemDto[];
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

  @ApiPropertyOptional({ enum: PAGE_LANGUAGES, description: "The reader's page language (story 15-03), as for the full search" })
  @IsOptional()
  @IsIn(PAGE_LANGUAGES)
  lang?: PageLanguage;
}

/** An author whose name holds the query, among the copies in stock that match it. */
export class SuggestAuthorDto {
  @ApiProperty({ description: 'As the books spell it', example: 'Mongo Beti' }) name: string;
  @ApiProperty({ description: 'Distinct books of theirs in stock among the matches', example: 9 }) books: number;
  @ApiProperty({ description: 'Distinct shops that have them', example: 5 }) shops: number;
}

/** The live search: the full search's first books and total, and the matching authors. No facets, no cursor. */
export class SuggestResultsDto {
  @ApiProperty({ description: 'The query as searched: trimmed, spaces collapsed', example: 'mongo' }) query: string;
  @ApiProperty({ description: 'Books in stock that match: the full search\'s `total`', example: 9 }) total: number;
  @ApiProperty({ type: [BookCardDto], description: `The first ${SUGGEST_SIZE} books of the full search, in its order`, maxItems: SUGGEST_SIZE })
  items: BookCardDto[];
  @ApiProperty({ type: [SuggestAuthorDto], description: `Up to ${SUGGEST_AUTHORS}, most books first`, maxItems: SUGGEST_AUTHORS })
  authors: SuggestAuthorDto[];
}
