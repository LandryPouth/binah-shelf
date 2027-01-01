import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { SLUG_MAX } from '../slug.js';

/** How many pages one sitemap answer lists (story 14-06): the web reads the next with `nextCursor`. */
export const SITEMAP_PAGE_SIZE = 1000;

/** The page size the sitemap services read; a test lowers it to walk the cursor over a few rows. */
export const sitemapPaging = { size: SITEMAP_PAGE_SIZE };

/** A slug as the addresses carry it; the cursor is the last slug of the page before. */
/**
 * The longest cursor: a slug is `SLUG_MAX` from `slugify`, plus `-<n>` when `freeSlug` numbers a
 * taken one (review 14-06: a 102-character slug ending a page must not refuse the next).
 */
export const CURSOR_MAX = SLUG_MAX + 12;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** `GET /v1/sitemap/…?cursor=`: none for the first page, then the previous answer's `nextCursor`. */
export class SitemapQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: CURSOR_MAX, pattern: SLUG.source, description: "The previous page's `nextCursor`" })
  @IsOptional()
  @IsString()
  @MaxLength(CURSOR_MAX)
  @Matches(SLUG)
  cursor?: string;
}

/** One public page of the sitemap: its slug and when it last changed. Nothing else. */
export class SitemapEntryDto {
  @ApiProperty({ example: 'les-impatientes' }) slug: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: string;
}

/** A book's canonical address in each interface language (story 15-14): of its two titles, when it has two. */
export class SitemapAddressesDto {
  @ApiProperty({ example: 'une-vie-de-boy' }) fr: string;
  @ApiProperty({ example: 'houseboy' }) en: string;
}

/** A book's entry: one per book, all its titles. `slug` is its oldest printing's, the cursor's. */
export class BookSitemapEntryDto extends SitemapEntryDto {
  @ApiProperty({ type: SitemapAddressesDto }) addresses: SitemapAddressesDto;
}

/** A page of books, by slug; `nextCursor` null on the last page. */
export class BookSitemapPageDto {
  @ApiProperty({ type: [BookSitemapEntryDto] }) items: BookSitemapEntryDto[];
  @ApiProperty({ type: String, nullable: true, description: 'Pass it as `cursor` for the next page; null: no more' })
  nextCursor: string | null;
}

/** A page of public slugs, by slug; `nextCursor` null on the last page. */
export class SitemapPageDto {
  @ApiProperty({ type: [SitemapEntryDto] }) items: SitemapEntryDto[];
  @ApiProperty({ type: String, nullable: true, description: 'Pass it as `cursor` for the next page; null: no more' })
  nextCursor: string | null;
}

/** The page of `rows` (read with one row more than the page size): the page, and its cursor when there is more. */
export function sitemapPage(rows: { slug: string; updatedAt: Date }[], size: number): SitemapPageDto {
  const page = rows.slice(0, size);
  return {
    items: page.map((row) => ({ slug: row.slug, updatedAt: row.updatedAt.toISOString() })),
    nextCursor: rows.length > size ? page[page.length - 1]!.slug : null,
  };
}
