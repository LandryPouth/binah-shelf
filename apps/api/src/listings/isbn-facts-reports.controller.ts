import { Body, Controller, HttpStatus, Param, Post, Res } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCreatedResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import type { Response } from 'express';
import { FactsReportBodyDto, IsbnFactsService } from '../catalog/public/index.js';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { NOT_APPROVED } from './seller-listings.controller.js';
import { SellerListingsService } from './seller-listings.service.js';

/** « Signaler une erreur » (story 15-07): a shop names the facts of an ISBN it finds wrong; the owner corrects them on the guichet. */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/isbn-facts')
export class IsbnFactsReportsController {
  constructor(
    private readonly listings: SellerListingsService,
    private readonly facts: IsbnFactsService,
  ) {}

  @Post(':isbn/reports')
  @PerUserLimit('perUserFactsReport')
  @ApiCreatedResponse({ description: 'The shop\'s first open report of this ISBN' })
  @ApiOkResponse({ description: 'Sent again: the shop\'s open report of this ISBN updated, still one' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'ISBN_INVALID; VALIDATION_FAILED: no fact named, an unknown one, a note over 300 characters or holding a phone, link, email or HTML' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'FACTS_NOT_FOUND: Binah shows no facts for this ISBN' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 10 reports a day for this account' })
  async report(
    @CurrentUser() user: SessionUser,
    @Param('isbn') isbn: string,
    @Body() body: FactsReportBodyDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const shop = await this.listings.shop(user);
    const { created } = await this.facts.report(shop.id, user.id, isbn, body.fields, body.note ?? null);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
  }
}
