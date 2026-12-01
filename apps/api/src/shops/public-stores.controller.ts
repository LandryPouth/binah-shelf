import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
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
  @ApiOkResponse({ type: PublicStoreListDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: '`VALIDATION_FAILED`: an unknown city, speciality or condition, or an unknown field' })
  list(@Query() query: PublicStoresQueryDto): Promise<PublicStoreListDto> {
    return this.stores.list(query);
  }

  @Get(':slug')
  @ApiOkResponse({ type: PublicStoreDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'STORE_NOT_FOUND: unknown, or not approved' })
  async findOne(@Param('slug') slug: string): Promise<PublicStoreDto> {
    const store = await this.stores.findApproved(slug);
    if (!store) throw new ApiError(HttpStatus.NOT_FOUND, 'STORE_NOT_FOUND', 'Cette boutique est introuvable.');
    return store;
  }
}
