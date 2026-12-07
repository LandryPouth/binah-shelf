import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { listingIdPipe } from './listing-id.pipe.js';
import { StockHistoryPageDto, StockHistoryQueryDto } from './stock-history.dto.js';
import { StockHistoryService } from './stock-history.service.js';

const forbidden = 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or one never approved (not approved and no copy listed)';
const badCursor = 'INVALID_CURSOR: `cursor` is not a `next` of this history; VALIDATION_FAILED: an unknown field';

/**
 * The stock history on « Mes livres » (story 05-03): the shop's movements, newest first, 20 a page,
 * and one book's. Read only: no route deletes a movement (kept forever, decided by the human on 05/12/2026).
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller')
export class StockHistoryController {
  constructor(private readonly history: StockHistoryService) {}

  @Get('stock-movements')
  @ApiOkResponse({ type: StockHistoryPageDto, description: 'The shop\'s movements, newest first, 20 a page' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: badCursor })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: forbidden })
  shop(@CurrentUser() user: SessionUser, @Query() query: StockHistoryQueryDto): Promise<StockHistoryPageDto> {
    return this.history.shop(user, query.cursor);
  }

  @Get('listings/:id/stock-movements')
  @ApiOkResponse({ type: StockHistoryPageDto, description: 'One copy\'s movements, newest first, 20 a page' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: badCursor })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: forbidden })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'LISTING_NOT_FOUND: unknown, or another shop\'s copy (its existence is not said)' })
  listing(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string, @Query() query: StockHistoryQueryDto): Promise<StockHistoryPageDto> {
    return this.history.listing(user, id, query.cursor);
  }
}
