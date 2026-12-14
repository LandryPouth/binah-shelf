import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { ReaderRequestsService } from './reader-requests.service.js';
import { CreateRequestDto, MyRequestDto, MyRequestsDto, PublicRequestsDto, RequestListQueryDto, RequestSupportDto } from './requests.dto.js';

const requestId = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'REQUEST_NOT_FOUND', 'Cette demande n’est plus ouverte.'),
});

/**
 * « On cherche… » (stories 11-01, 11-04): the public lists, anonymous; the signed-in reader's own
 * requests and their « moi aussi ».
 */
@ApiTags('requests')
@Controller('requests')
export class ReaderRequestsController {
  constructor(private readonly requests: ReaderRequestsService) {}

  @Get()
  @ApiOkResponse({ type: PublicRequestsDto, description: 'Anonymous: never a reader’s id or name. Hidden requests left out; open ones only before their 60 days' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'INVALID_CURSOR: a `cursor` that is not a `nextCursor`; VALIDATION_FAILED: an unknown tab, city or field' })
  list(@Query() { tab = 'popular', city, cursor, limit }: RequestListQueryDto): Promise<PublicRequestsDto> {
    return this.requests.list(tab, city, cursor, limit);
  }

  @Post()
  // Decorators apply bottom-up: the session guard is listed first, so it runs before the limit.
  @PerUserLimit('perUserRequest')
  @UseGuards(JwtAuthGuard)
  @ApiCreatedResponse({ type: MyRequestDto, description: 'Published at once, OPEN for 60 days, seen by the approved shops of its city' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED, `details` naming each field: title 2–120 characters once trimmed, author ≤ 80, details ≤ 160, no hidden character, no phone, link, email or HTML (`TEXT_CONTAINS_*`, story 14-02); city one of `City`; an unknown field (story 11-09: a budget too). BOOK_NOT_FOUND: `bookSlug` names no book',
  })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'TOO_MANY_OPEN_REQUESTS: 10 open requests already (owner decision 7)' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 10 requests a minute from one account (`Retry-After`)' })
  create(@CurrentUser() user: SessionUser, @Body() dto: CreateRequestDto): Promise<MyRequestDto> {
    return this.requests.create(user.id, dto);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  @ApiOkResponse({ type: MyRequestsDto })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
  mine(@CurrentUser() user: SessionUser): Promise<MyRequestsDto> {
    return this.requests.mine(user.id);
  }

  @Post(':id/support')
  @HttpCode(HttpStatus.OK)
  // Decorators apply bottom-up: the session guard is listed first, so it runs before the limit.
  @PerUserLimit('perUserSupport')
  @UseGuards(JwtAuthGuard)
  @ApiOkResponse({ type: RequestSupportDto, description: '« moi aussi »: idempotent, counted once' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'REQUEST_NOT_FOUND: no such open request' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'OWN_REQUEST: the caller’s own request' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 60 a minute from one account (`Retry-After`)' })
  support(@CurrentUser() user: SessionUser, @Param('id', requestId) id: string): Promise<RequestSupportDto> {
    return this.requests.support(user.id, id);
  }

  @Delete(':id/support')
  // Decorators apply bottom-up: the session guard is listed first, so it runs before the limit.
  @PerUserLimit('perUserSupport')
  @UseGuards(JwtAuthGuard)
  @ApiOkResponse({ type: RequestSupportDto, description: '« vous aussi » withdrawn: idempotent' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'REQUEST_NOT_FOUND: no such open request' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 60 a minute from one account (`Retry-After`)' })
  unsupport(@CurrentUser() user: SessionUser, @Param('id', requestId) id: string): Promise<RequestSupportDto> {
    return this.requests.unsupport(user.id, id);
  }
}
