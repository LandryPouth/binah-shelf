import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBadRequestResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { listingIdPipe } from './listing-id.pipe.js';
import { StockSummaryDto, StockThresholdDto, StockThresholdResultDto } from './stock-alerts.dto.js';
import { StockAlertsService } from './stock-alerts.service.js';

/**
 * « Stock bas », « Épuisés », « Réservés » (story 05-04): the shop's counts, and a copy's
 * « Alerte stock bas à ». The caller's own shop only; no shop id anywhere.
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller')
export class StockAlertsController {
  constructor(private readonly alerts: StockAlertsService) {}

  @Get('stock/summary')
  @ApiOkResponse({ type: StockSummaryDto, description: 'The caller\'s shop: how many copies are low, sold out, held' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop' })
  summary(@CurrentUser() user: SessionUser): Promise<StockSummaryDto> {
    return this.alerts.summary(user);
  }

  @Put('listings/:id/stock-threshold')
  @ApiOkResponse({ type: StockThresholdResultDto, description: 'Saved: the copy\'s threshold and where its stock now stands. No stock movement is written' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: `threshold` not a whole number within 0–99, or an unknown field. Nothing is written' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'LISTING_NOT_FOUND: unknown, or another shop\'s copy (its existence is not said)' })
  setThreshold(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string, @Body() dto: StockThresholdDto): Promise<StockThresholdResultDto> {
    return this.alerts.setThreshold(user, id, dto.threshold);
  }
}
