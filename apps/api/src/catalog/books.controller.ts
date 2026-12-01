import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { BookPageDto } from './book-page.dto.js';
import { BooksService } from './books.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `listing` as the page reads it: one UUID, or absent (a public page never answers 400 for it). */
export function readListingId(listing: unknown): string | undefined {
  return typeof listing === 'string' && UUID.test(listing) ? listing.toLowerCase() : undefined;
}

@ApiTags('books')
@Controller('books')
export class BooksController {
  constructor(private readonly books: BooksService) {}

  /** Public, throttled like every route (global guard). */
  @Get(':slug')
  @ApiQuery({
    name: 'listing',
    required: false,
    schema: { type: 'string', format: 'uuid' },
    description:
      "The copy to show. Unknown, of another book, or not a UUID: the default copy (in stock and cheapest, then the oldest; else the most recently sold out). The response's `listing.id` says which",
  })
  @ApiOkResponse({ type: BookPageDto })
  @ApiNotFoundResponse({ description: 'Unknown book', type: ApiErrorDto })
  async getBookPage(@Param('slug') slug: string, @Query('listing') listing?: unknown): Promise<BookPageDto> {
    const page = await this.books.findBookPage(slug, readListingId(listing));
    if (!page)
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'BOOK_NOT_FOUND',
        'Ce livre est introuvable.',
      );
    return page;
  }
}
