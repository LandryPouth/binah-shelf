import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { DisagreeDisputeDto, DisputeMessageDto, DisputeViewDto, RefundDisputeDto } from './disputes.dto.js';
import { DisputesService } from './disputes.service.js';

const NOT_FOUND = 'ORDER_NOT_FOUND: unknown, or another shop’s; DISPUTE_NOT_FOUND: no dispute on this order';
const CLOSED = 'DISPUTE_CLOSED: the latest dispute is settled or decided';

/**
 * The shop's side of a dispute (story 09-04): the owner of the order's shop only — its approved shop
 * for a write, its suspended one still reads. Another shop's order: the 404 of an unknown one.
 * Writes count in `perUserDispute` (20 an hour).
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/orders')
@ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved' })
export class SellerDisputesController {
  constructor(private readonly disputes: DisputesService) {}

  @Get(':ref/dispute')
  @ApiOkResponse({ type: DisputeViewDto, description: 'The latest dispute of the parcel (or null), with each book’s picking tick and its copy’s photos' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND: unknown, or another shop’s' })
  read(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<DisputeViewDto> {
    return this.disputes.shopView(user.id, ref.toUpperCase());
  }

  @Post(':ref/dispute/messages')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserDispute')
  @ApiOkResponse({ type: DisputeViewDto, description: 'The message added; the shop’s first answer turns the dispute SHOP_ANSWERED' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; PHOTO_NOT_AVAILABLE' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: CLOSED })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  message(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Body() body: DisputeMessageDto): Promise<DisputeViewDto> {
    return this.disputes.message('SHOP', user.id, ref.toUpperCase(), body);
  }

  @Post(':ref/dispute/refund')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserDispute')
  @ApiOkResponse({ type: DisputeViewDto, description: 'RESOLVED by the shop: REFUND_ALL (every line) or REFUND_ITEMS (lines of the dispute). No money moves here (epic 08)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; DISPUTE_REFUND_INVALID: neither the whole order nor lines of the dispute' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: `DISPUTE_ALREADY_ESCALATED: Binah Shelf decides; ${CLOSED}` })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  refund(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Body() body: RefundDisputeDto): Promise<DisputeViewDto> {
    return this.disputes.refund(user.id, ref.toUpperCase(), body.itemIds);
  }

  @Post(':ref/dispute/disagree')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserDispute')
  @ApiOkResponse({ type: DisputeViewDto, description: '« Je ne suis pas d’accord »: SHOP_ANSWERED' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; PHOTO_NOT_AVAILABLE' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: CLOSED })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  disagree(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Body() body: DisagreeDisputeDto): Promise<DisputeViewDto> {
    return this.disputes.disagree(user.id, ref.toUpperCase(), body);
  }

  @Post(':ref/dispute/resolve')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserDispute')
  @ApiOkResponse({ type: DisputeViewDto, description: '« Marquer comme résolu »: proposed; the reader confirms it' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: `DISPUTE_ALREADY_ESCALATED: Binah Shelf decides; ${CLOSED}` })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  resolve(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<DisputeViewDto> {
    return this.disputes.resolve('SHOP', user.id, ref.toUpperCase());
  }

  @Post(':ref/dispute/escalate')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserDispute')
  @ApiOkResponse({ type: DisputeViewDto, description: 'ESCALATED: Binah Shelf looks at it (story 09-05)' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: `DISPUTE_TOO_EARLY: before 24 h after the opening; DISPUTE_ALREADY_ESCALATED; ${CLOSED}` })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  escalate(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<DisputeViewDto> {
    return this.disputes.escalate('SHOP', user.id, ref.toUpperCase());
  }
}
