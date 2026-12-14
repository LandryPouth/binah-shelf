import { Controller, Get, Header, Headers, HttpStatus, Param, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiHeader, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { readerLocale } from '../translation/public/index.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { PublicStoreDto, PublicStoreListDto, PublicStoresQueryDto } from './public-stores.dto.js';
import { PublicStoresService } from './public-stores.service.js';

/**
 * The public shops (story 03-01: one shop by its slug; story 03-05: the list and the page's
 * details). Public, throttled like every route. Only an APPROVED shop exists for a visitor: a
 * pending one is in no list and answers exactly as an unknown slug.
 */
@ApiTags('stores')
@Controller('stores')
export class PublicStoresController {
  constructor(private readonly stores: PublicStoresService) {}

  @Get()
  // Story 12-06: each tagline in the reader's language, so a shared cache keeps one copy per language.
  @Header('Vary', 'Accept-Language')
  @ApiHeader({ name: 'accept-language', required: false, description: "The page's language, fr or en (anything else reads as fr): each tagline comes in it when the translation memory holds it" })
  @ApiOkResponse({ type: PublicStoreListDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: '`VALIDATION_FAILED`: an unknown city, speciality or condition, or an unknown field' })
  list(@Query() query: PublicStoresQueryDto, @Headers('accept-language') acceptLanguage?: string): Promise<PublicStoreListDto> {
    return this.stores.list(query, readerLocale(acceptLanguage));
  }

  @Get(':slug')
  @Header('Vary', 'Accept-Language')
  @ApiHeader({ name: 'accept-language', required: false, description: "The page's language, fr or en (anything else reads as fr): the tagline and « À propos » come in it when translated" })
  @ApiOkResponse({ type: PublicStoreDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'STORE_NOT_FOUND: unknown, or not approved' })
  async findOne(@Param('slug') slug: string, @Headers('accept-language') acceptLanguage?: string): Promise<PublicStoreDto> {
    const store = await this.stores.findApproved(slug, readerLocale(acceptLanguage));
    if (!store) throw new ApiError(HttpStatus.NOT_FOUND, 'STORE_NOT_FOUND', 'Cette boutique est introuvable.');
    return store;
  }
}
