import { Controller, Get, Header, Headers, HttpStatus, Param } from '@nestjs/common';
import { ApiHeader, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { readerLocale } from '../translation/public/index.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { BookPageDto } from './book-page.dto.js';
import { BooksService } from './books.service.js';

@ApiTags('books')
@Controller('books')
export class BooksController {
  constructor(private readonly books: BooksService) {}

  /**
   * Public, throttled like every route (global guard). Every offer of the book: a `?listing=` is the web's anchor, never read here.
   * Each offer's description in the reader's language (story 12-04): `Accept-Language`, which the web sets to the page's, fr or en; else French.
   */
  @Get(':slug')
  // The page differs by Accept-Language: a shared cache keeps one copy per language.
  @Header('Vary', 'Accept-Language')
  @ApiHeader({ name: 'accept-language', required: false, description: "The page's language, fr or en (anything else reads as fr): each offer's description comes in it when translated" })
  @ApiOkResponse({ type: BookPageDto })
  @ApiNotFoundResponse({ description: 'Unknown book', type: ApiErrorDto })
  async getBookPage(@Param('slug') slug: string, @Headers('accept-language') acceptLanguage?: string): Promise<BookPageDto> {
    const page = await this.books.findBookPage(slug, readerLocale(acceptLanguage));
    if (!page)
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'BOOK_NOT_FOUND',
        'Ce livre est introuvable.',
      );
    return page;
  }
}
