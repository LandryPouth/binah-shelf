import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import {
  CurrentUser,
  Roles,
  type SessionUser,
} from '../identity/public/index.js';
import { ListingModerationReasonDto } from './admin-listings.dto.js';
import { ReportedCopyListDto, ReportsClosedDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

/** A route id that is not a UUID: the same 404 as an unknown one, in the API's shape. */
const listingId = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ApiError(
      HttpStatus.NOT_FOUND,
      'LISTING_NOT_FOUND',
      'Cet exemplaire est introuvable.',
    ),
});

/**
 * « Signalement » rows of « À traiter » (story 10-05): the copies readers reported, one row per
 * copy, and the owner's « Retirer » (10-04's removal, the reports closed with it) or « Ignorer ».
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/reports')
export class AdminReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @ApiOkResponse({ type: ReportedCopyListDto })
  queue(): Promise<ReportedCopyListDto> {
    return this.reports.queue();
  }

  @Post(':listingId/remove')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'listingId', format: 'uuid' })
  @ApiOkResponse({
    type: ReportsClosedDto,
    description:
      'The copy REMOVED (10-04, journaled with the reason) and its open reports closed REMOVED, together; a copy already REMOVED stays so, its reports closed with one REPORT_CLOSED_REMOVED line carrying the reason',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED: a reason of 5 to 300 characters',
  })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description:
      'LISTING_NOT_FOUND; REPORT_NOT_FOUND: no open report left on the copy (nothing changed)',
  })
  remove(
    @Param('listingId', listingId) id: string,
    @Body() dto: ListingModerationReasonDto,
    @CurrentUser() admin: SessionUser,
  ): Promise<ReportsClosedDto> {
    return this.reports.remove(id.toLowerCase(), admin, dto.reason);
  }

  @Post(':listingId/dismiss')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'listingId', format: 'uuid' })
  @ApiOkResponse({
    type: ReportsClosedDto,
    description:
      'Its open reports closed DISMISSED, one REPORT_DISMISSED journal line; the copy stays as it is',
  })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description:
      'LISTING_NOT_FOUND; REPORT_NOT_FOUND: no open report left on the copy',
  })
  dismiss(
    @Param('listingId', listingId) id: string,
    @CurrentUser() admin: SessionUser,
  ): Promise<ReportsClosedDto> {
    return this.reports.dismiss(id.toLowerCase(), admin);
  }
}
