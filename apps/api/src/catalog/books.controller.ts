import { Controller, Get, HttpStatus, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { BookPageDto } from './book-page.dto.js';
import { BooksService } from './books.service.js';

@ApiTags('books')
@Controller('books')
export class BooksController {
  constructor(private readonly books: BooksService) {}

  /** Public, throttled like every route (global guard). Every offer of the book: a `?listing=` is the web's anchor, never read here. */
  @Get(':slug')
  @ApiOkResponse({ type: BookPageDto })
  @ApiNotFoundResponse({ description: 'Unknown book', type: ApiErrorDto })
  async getBookPage(@Param('slug') slug: string): Promise<BookPageDto> {
    const page = await this.books.findBookPage(slug);
    if (!page)
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'BOOK_NOT_FOUND',
        'Ce livre est introuvable.',
      );
    return page;
  }
}
