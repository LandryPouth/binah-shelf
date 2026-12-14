import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCreatedResponse, ApiOkResponse, ApiTags, ApiTooManyRequestsResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { ReaderRequestsService } from './reader-requests.service.js';
import { CreateRequestDto, MyRequestDto, MyRequestsDto } from './requests.dto.js';

/** « On cherche… » and « Mes demandes » (story 11-01): the signed-in reader's own requests only. */
@ApiTags('requests')
@Controller('requests')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class ReaderRequestsController {
  constructor(private readonly requests: ReaderRequestsService) {}

  @Post()
  @PerUserLimit('perUserRequest')
  @ApiCreatedResponse({ type: MyRequestDto, description: 'Published at once, OPEN for 60 days, seen by the approved shops of its city' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED, `details` naming each field: title 2–120 characters once trimmed, no hidden character, no phone, link, email or HTML (`TEXT_CONTAINS_*`, story 14-02); city one of `City`; an unknown field',
  })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 10 requests a minute from one account (`Retry-After`)' })
  create(@CurrentUser() user: SessionUser, @Body() dto: CreateRequestDto): Promise<MyRequestDto> {
    return this.requests.create(user.id, dto);
  }

  @Get('mine')
  @ApiOkResponse({ type: MyRequestsDto })
  async mine(@CurrentUser() user: SessionUser): Promise<MyRequestsDto> {
    return { items: await this.requests.mine(user.id) };
  }
}
