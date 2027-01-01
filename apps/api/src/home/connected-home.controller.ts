import { Body, Controller, Get, Header, HttpCode, HttpStatus, Post, Put, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { PageLangQueryDto } from '../catalog/public/index.js';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { ConnectedHomeDto, PutTastesDto, RecordViewDto, TastesDto } from './connected-home.dto.js';
import { ConnectedHomeService } from './connected-home.service.js';
import { ReaderSignals } from './reader-signals.service.js';

/** Per reader: never kept by a browser, a proxy or a CDN (the public home is `GET /v1/home`). */
const PRIVATE = 'private, no-store';

/**
 * The connected home (story 11-07): the signed-in reader's own home, tastes and opened books. Every
 * route is keyed on the session (`@CurrentUser`), never on an id from the request; the answers are
 * private and never cached. A separate route from `GET /v1/home`, which keeps its shared cache and
 * never sees a session.
 */
@ApiTags('home')
@Controller('me')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class ConnectedHomeController {
  constructor(
    private readonly home: ConnectedHomeService,
    private readonly signals: ReaderSignals,
  ) {}

  @Get('home')
  @Header('Cache-Control', PRIVATE)
  @ApiOkResponse({ type: ConnectedHomeDto, description: 'The reader’s own home; `Cache-Control: private, no-store`. A block that fails is left out.' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: a language other than fr or en, or an unknown field' })
  connectedHome(@CurrentUser() user: SessionUser, @Query() query: PageLangQueryDto): Promise<ConnectedHomeDto> {
    return this.home.home(user, new Date(), query.lang);
  }

  @Put('tastes')
  @Header('Cache-Control', PRIVATE)
  @PerUserLimit('perUserTastes')
  @ApiBody({ type: PutTastesDto })
  @ApiOkResponse({ type: TastesDto, description: 'The reader’s tastes now; the picks follow at once (outside the weekly stability)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: an unknown taste, one twice, or another field' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 30 saves a minute from one account (`perUserTastes`)' })
  async putTastes(@CurrentUser() user: SessionUser, @Body() body: PutTastesDto): Promise<TastesDto> {
    return { tastes: await this.signals.setTastes(user.id, body.tastes) };
  }

  @Post('views')
  @HttpCode(HttpStatus.NO_CONTENT)
  @PerUserLimit('perUserView')
  @ApiBody({ type: RecordViewDto })
  @ApiNoContentResponse({ description: 'Recorded, at most once per book and Douala day; never shown to shops' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'BOOK_NOT_FOUND' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 300 a day from one account (`perUserView`)' })
  async recordView(@CurrentUser() user: SessionUser, @Body() body: RecordViewDto): Promise<void> {
    await this.signals.recordView(user.id, body.bookSlug);
  }
}
