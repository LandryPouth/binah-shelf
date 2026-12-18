import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { DisputeMessageDto, DisputeViewDto, OpenDisputeDto } from './disputes.dto.js';
import { DisputesService } from './disputes.service.js';

const NOT_FOUND = "ORDER_NOT_FOUND: unknown, or another reader's; DISPUTE_NOT_FOUND: no dispute on this order";
const CLOSED = 'DISPUTE_CLOSED: the latest dispute is settled or decided';

/**
 * The reader's side of a dispute (story 09-04): the order's buyer only; anyone else gets the 404 of
 * an unknown order. Writes count in `perUserDispute` (20 an hour).
 */
@ApiTags('disputes')
@Controller('orders')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class DisputesController {
  constructor(private readonly disputes: DisputesService) {}

  @Get(':ref/dispute')
  @ApiOkResponse({ type: DisputeViewDto, description: 'The latest dispute of the order (or null), and the reasons open now' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's" })
  read(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<DisputeViewDto> {
    return this.disputes.readerView(user.id, ref.toUpperCase());
  }

  @Post(':ref/dispute')
  @PerUserLimit('perUserDispute')
  @ApiCreatedResponse({ type: DisputeViewDto, description: 'Opened (OPEN; ESCALATED at once for CODE_CONTESTED or a 4th dispute in 90 days)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED (a reason of the list, a text of 10 to 1 000 characters without contact details); DISPUTE_ITEMS_INVALID; PHOTO_NOT_AVAILABLE' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's" })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'DISPUTE_WINDOW_CLOSED: outside the reason’s window; DISPUTE_ALREADY_OPEN; DISPUTE_ALREADY_SETTLED: the order was refunded or decided' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'DISPUTE_PHOTO_REQUIRED: WRONG_BOOK, CONDITION_NOT_AS_DESCRIBED and DAMAGED_OR_PAGES_MISSING need a photo' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  open(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Body() body: OpenDisputeDto): Promise<DisputeViewDto> {
    return this.disputes.open(user.id, ref.toUpperCase(), body);
  }

  @Post(':ref/dispute/messages')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserDispute')
  @ApiOkResponse({ type: DisputeViewDto, description: 'The message added to the thread' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; PHOTO_NOT_AVAILABLE' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: CLOSED })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  message(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Body() body: DisputeMessageDto): Promise<DisputeViewDto> {
    return this.disputes.message('READER', user.id, ref.toUpperCase(), body);
  }

  @Post(':ref/dispute/resolve')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserDispute')
  @ApiOkResponse({ type: DisputeViewDto, description: 'RESOLVED with no refund (the reader settles, or confirms the shop’s « résolu »)' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: `DISPUTE_ALREADY_ESCALATED: Binah Shelf decides; ${CLOSED}` })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  resolve(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<DisputeViewDto> {
    return this.disputes.resolve('READER', user.id, ref.toUpperCase());
  }

  @Post(':ref/dispute/escalate')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserDispute')
  @ApiOkResponse({ type: DisputeViewDto, description: 'ESCALATED: Binah Shelf looks at it (story 09-05)' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: `DISPUTE_TOO_EARLY: before 24 h after the opening; DISPUTE_ALREADY_ESCALATED; ${CLOSED}` })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  escalate(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<DisputeViewDto> {
    return this.disputes.escalate('READER', user.id, ref.toUpperCase());
  }
}
