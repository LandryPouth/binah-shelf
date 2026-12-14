import { Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { AnswerRequestDto, RequestAnswerDto, SellerRequestsDto } from './requests.dto.js';
import { SellerRequestsService } from './seller-requests.service.js';

const NOT_APPROVED = 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved';

/** An id that is not a UUID names no request. */
const requestIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'REQUEST_NOT_FOUND', 'Cette demande est introuvable.'),
});

/** « Demandes des lecteurs » (story 11-01): the caller's approved shop only; no shop id anywhere. */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/requests')
export class SellerRequestsController {
  constructor(private readonly requests: SellerRequestsService) {}

  @Get()
  @ApiOkResponse({ type: SellerRequestsDto, description: 'The open requests of the shop’s city: title, city and date, never the reader' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  async list(@CurrentUser() user: SessionUser): Promise<SellerRequestsDto> {
    return { items: await this.requests.list(user.id) };
  }

  @Post(':id/answer')
  @PerUserLimit('perUserRequestAnswer')
  @ApiCreatedResponse({ type: RequestAnswerDto, description: '« Je l’ai »: saved, and the reader is told on WhatsApp (after the commit, whatever becomes of the message)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: priceXaf a whole number of francs, 100–500 000; an unknown field' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'REQUEST_NOT_FOUND: unknown, of another city, no longer open, or past its 60 days' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ALREADY_ANSWERED: the shop answered it already' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 30 answers a minute from one account (`Retry-After`)' })
  answer(@CurrentUser() user: SessionUser, @Param('id', requestIdPipe) id: string, @Body() dto: AnswerRequestDto): Promise<RequestAnswerDto> {
    return this.requests.answer(user.id, id.toLowerCase(), dto.priceXaf);
  }
}
