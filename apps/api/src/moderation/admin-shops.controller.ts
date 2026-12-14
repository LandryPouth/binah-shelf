import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import {
  CurrentUser,
  Roles,
  type SessionUser,
} from '../identity/public/index.js';
import {
  type ShopStanding,
  ShopSuspensionService,
} from '../shops/public/index.js';
import {
  AdminShopListDto,
  AdminShopsQueryDto,
  ShopModerationReasonDto,
  ShopStandingDto,
} from './admin-shops.dto.js';

/** A route id that is not a UUID: the same 404 as an unknown one, in the API's shape. */
const shopId = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ApiError(
      HttpStatus.NOT_FOUND,
      'SHOP_NOT_FOUND',
      'Cette boutique est introuvable.',
    ),
});

const NOT_SUSPENDABLE =
  'SHOP_NOT_SUSPENDABLE: the shop is pending, refused, a draft or awaiting changes';

function toDto(shop: ShopStanding): ShopStandingDto {
  return {
    id: shop.id,
    status: shop.status as ShopStandingDto['status'],
    suspendedAt: shop.suspendedAt?.toISOString() ?? null,
  };
}

/**
 * The guichet's « Toutes les boutiques » (story 10-03): the approved and suspended shops, and the
 * owner's suspension and reinstatement, each with a reason kept in the journal.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/shops')
export class AdminShopsController {
  constructor(private readonly suspensions: ShopSuspensionService) {}

  @Get()
  @ApiOkResponse({ type: AdminShopListDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED; INVALID_CURSOR',
  })
  async list(@Query() query: AdminShopsQueryDto): Promise<AdminShopListDto> {
    const { items, nextCursor } = await this.suspensions.list(query);
    return {
      items: items.map((shop) => ({
        ...shop,
        city: shop.city as AdminShopListDto['items'][number]['city'],
        suspendedAt: shop.suspendedAt?.toISOString() ?? null,
      })),
      nextCursor,
    };
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({
    type: ShopStandingDto,
    description:
      'Suspended (or already): hidden from every public page, its owner’s writes refused',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED: a reason of 5 to 300 characters',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'SHOP_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: NOT_SUSPENDABLE })
  async suspend(
    @Param('id', shopId) id: string,
    @Body() dto: ShopModerationReasonDto,
    @CurrentUser() admin: SessionUser,
  ): Promise<ShopStandingDto> {
    return toDto(await this.suspensions.suspend(id, admin.id, dto.reason));
  }

  @Post(':id/reinstate')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({
    type: ShopStandingDto,
    description: 'Approved again (or already): public again, as it was',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED: a reason of 5 to 300 characters',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'SHOP_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: NOT_SUSPENDABLE })
  async reinstate(
    @Param('id', shopId) id: string,
    @Body() dto: ShopModerationReasonDto,
    @CurrentUser() admin: SessionUser,
  ): Promise<ShopStandingDto> {
    return toDto(await this.suspensions.reinstate(id, admin.id, dto.reason));
  }
}
