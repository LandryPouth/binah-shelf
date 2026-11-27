import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BookPageDto } from './book-page.dto.js';
import { BooksService } from './books.service.js';

@ApiTags('books')
@Controller('books')
export class BooksController {
  constructor(private readonly books: BooksService) {}

  @Get(':slug')
  @ApiOkResponse({ type: BookPageDto })
  @ApiNotFoundResponse({ description: 'Unknown book' })
  async getBookPage(@Param('slug') slug: string): Promise<BookPageDto> {
    const page = await this.books.findBookPage(slug);
    if (!page) throw new NotFoundException('Book not found');
    return page;
  }
}
