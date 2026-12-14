import {
  Body,
  Controller,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  type PipeTransform,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import {
  CurrentUser,
  JwtAuthGuard,
  type SessionUser,
} from '../identity/public/index.js';
import { ListingReportSentDto, PostListingReportDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

/** A copy id that is not a UUID: the same 404 as an unknown one. */
const listingId = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ApiError(
      HttpStatus.NOT_FOUND,
      'LISTING_NOT_FOUND',
      'Cet exemplaire est introuvable.',
    ),
});
/** Ids as Postgres writes them (lower case). */
const lowerCase: PipeTransform<string, string> = {
  transform: (value) => value.toLowerCase(),
};

type StatusResponse = { status(code: number): unknown };

/** « Signaler » on a book page's offer (story 10-05): any signed-in account, on a copy on sale that is not its own, 10 a day. */
@ApiTags('moderation')
@Controller('listings')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post(':id/reports')
  @PerUserLimit('perUserReport')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiCreatedResponse({ type: ListingReportSentDto, description: 'Saved' })
  @ApiOkResponse({
    type: ListingReportSentDto,
    description: 'The reader’s open report of this copy: no second row',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED: a reason of the list; a note of 1 to 300 characters, required for OTHER',
  })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description:
      'LISTING_NOT_FOUND: unknown, or not on sale (draft, withdrawn, removed, shop not approved)',
  })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'OWN_LISTING: a copy of the reader’s own shop',
  })
  @ApiTooManyRequestsResponse({
    type: ApiErrorDto,
    description: 'RATE_LIMITED: 10 reports a day per account',
  })
  async report(
    @CurrentUser() user: SessionUser,
    @Param('id', listingId, lowerCase) id: string,
    @Body() body: PostListingReportDto,
    @Res({ passthrough: true }) res: StatusResponse,
  ): Promise<ListingReportSentDto> {
    const sent = await this.reports.report(
      user,
      id,
      body.reason,
      body.note ?? null,
    );
    res.status(sent.created ? HttpStatus.CREATED : HttpStatus.OK);
    return { id: sent.id };
  }
}
