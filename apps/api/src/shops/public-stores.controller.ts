import { Controller, Get, HttpStatus, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { PublicStoreDto } from './public-stores.dto.js';
import { PublicStoresService } from './public-stores.service.js';

/**
 * The public shops (story 03-01: one shop by its slug; story 03-05 adds the list). Only an
 * APPROVED shop exists for a visitor: a pending one answers exactly as an unknown slug.
 */
@ApiTags('stores')
@Controller('stores')
export class PublicStoresController {
  constructor(private readonly stores: PublicStoresService) {}

  @Get(':slug')
  @ApiOkResponse({ type: PublicStoreDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'STORE_NOT_FOUND: unknown, or not approved' })
  async findOne(@Param('slug') slug: string): Promise<PublicStoreDto> {
    const store = await this.stores.findApproved(slug);
    if (!store) throw new ApiError(HttpStatus.NOT_FOUND, 'STORE_NOT_FOUND', 'Cette boutique est introuvable.');
    return store;
  }
}
