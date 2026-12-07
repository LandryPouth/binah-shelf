import { Body, Controller, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiCreatedResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { CreateStockMovementDto, StockCorrectionDto } from './stock-movements.dto.js';
import { StockMovementsService } from './stock-movements.service.js';

/** An id that is not a UUID names no copy. */
const listingIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Ce livre est introuvable dans votre boutique.'),
});

/**
 * « Corriger un stock » on « Mes livres » (story 05-01): the owner of an approved shop only; no
 * shop id anywhere, the shop is the caller's.
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/listings')
export class StockMovementsController {
  constructor(private readonly stock: StockMovementsService) {}

  @Post(':id/stock-movements')
  @ApiCreatedResponse({ type: StockCorrectionDto, description: 'The stock moved: its new quantity and the movement (author, reason, note, quantity after)' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED, `details` naming each field: `delta` a whole number, not 0, keeping `expectedQuantity + delta` within 0–999; `reason` one of StockReason fitting the sign of `delta`; `note` 1–200 characters, no hidden character; `expectedQuantity` 0–999; an unknown field. Nothing is written',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'LISTING_NOT_FOUND: unknown, or another shop\'s copy (its existence is not said)' })
  @ApiConflictResponse({ type: ApiErrorDto, description:
      'STOCK_CHANGED « Le stock de ce livre vient de changer. »: the stock no longer holds `expectedQuantity` (a double tap, a stale screen). STOCK_RESERVED « n exemplaire(s) réservé(s) par un paiement en cours. »: the stock would go below the copies held for a checkout (story 05-02), `details.reservedQuantity` says how many. Nothing is written',
  })
  correct(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string, @Body() dto: CreateStockMovementDto): Promise<StockCorrectionDto> {
    return this.stock.correct(user, id, dto);
  }
}
