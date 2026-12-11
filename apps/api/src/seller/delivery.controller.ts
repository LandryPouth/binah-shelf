import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBadRequestResponse, ApiForbiddenResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { DeliverySettingsService, PutDeliveryZonesDto, PutOrdersPauseDto, PutPickupDto, SellerDeliveryDto } from '../shops/public/index.js';

const NOT_APPROVED = 'SHOP_NOT_APPROVED: the session’s user owns no approved shop';

/**
 * « Réglages » › Livraison, Retrait & horaires (story 07-03): how the seller's own shop hands its
 * books over. Every route works on the shop owned by the session's user, never on an id the request
 * names (the body has no such field: unknown fields are refused).
 */
@ApiTags('seller')
@Roles('SELLER', 'ADMIN')
@Controller('seller/delivery')
export class SellerDeliveryController {
  constructor(private readonly delivery: DeliverySettingsService) {}

  @Get()
  @ApiOkResponse({ type: SellerDeliveryDto, description: 'Zones, pickup address, note, weekly hours, pause' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  settings(@CurrentUser() user: SessionUser): Promise<SellerDeliveryDto> {
    return this.delivery.mine(user);
  }

  @Put('zones')
  @ApiOkResponse({ type: SellerDeliveryDto, description: 'The zones replaced, in the order sent' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; DISTRICT_TWICE (a district, or the rest of a city, in two places)' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  zones(@Body() dto: PutDeliveryZonesDto, @CurrentUser() user: SessionUser): Promise<SellerDeliveryDto> {
    return this.delivery.putZones(user, dto.zones);
  }

  @Put('pickup')
  @ApiOkResponse({ type: SellerDeliveryDto, description: 'The pickup note and weekly hours replaced' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED (a day twice, closing not after opening)' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  pickup(@Body() dto: PutPickupDto, @CurrentUser() user: SessionUser): Promise<SellerDeliveryDto> {
    return this.delivery.putPickup(user, dto.note, dto.hours);
  }

  @Put('pause')
  @ApiOkResponse({ type: SellerDeliveryDto, description: 'The pause saved, or lifted with null' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED (from after until, until past or more than 60 days ahead)' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  pause(@Body() dto: PutOrdersPauseDto, @CurrentUser() user: SessionUser): Promise<SellerDeliveryDto> {
    return this.delivery.putPause(user, dto.pause);
  }
}
