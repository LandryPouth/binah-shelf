import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import {
  CreateStoreChangeRequestDto,
  SellerStoreDto,
  StoreChangeRequestDto,
  StoreChangeRequestListDto,
  StoreChangeRequestsService,
} from '../shops/public/index.js';

const NO_STORE = 'NO_STORE: the session’s user has no approved shop';

/**
 * « Ma vitrine » (story 03-07): the seller's own shop and its change requests. Every route works
 * on the shop owned by the session's user, never on an id the request names (the body has no
 * such field: unknown fields are refused).
 */
@ApiTags('seller')
@Roles('SELLER', 'ADMIN')
@Controller('seller/store')
export class SellerStoreController {
  constructor(private readonly changes: StoreChangeRequestsService) {}

  @Get()
  @ApiOkResponse({ type: SellerStoreDto, description: 'The live shop and its latest change request' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NO_STORE })
  store(@CurrentUser() user: SessionUser): Promise<SellerStoreDto> {
    return this.changes.mine(user);
  }

  @Post('change-requests')
  @ApiCreatedResponse({ type: StoreChangeRequestDto, description: 'PENDING, holding only the fields that differ from the live shop' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; NO_CHANGE; INVALID_SHOP_NAME' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NO_STORE })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'CHANGE_PENDING: another request waits' })
  request(@Body() dto: CreateStoreChangeRequestDto, @CurrentUser() user: SessionUser): Promise<StoreChangeRequestDto> {
    return this.changes.request(user, dto.changes, dto.reason);
  }

  @Delete('change-requests/current')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: StoreChangeRequestDto, description: 'CANCELLED' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: `${NO_STORE}; NO_PENDING_CHANGE` })
  cancel(@CurrentUser() user: SessionUser): Promise<StoreChangeRequestDto> {
    return this.changes.cancel(user);
  }

  @Get('change-requests')
  @ApiOkResponse({ type: StoreChangeRequestListDto, description: 'Newest first' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NO_STORE })
  async history(@CurrentUser() user: SessionUser): Promise<StoreChangeRequestListDto> {
    return { items: await this.changes.history(user) };
  }
}
