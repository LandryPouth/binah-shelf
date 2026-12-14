import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { FactsCorrectionDto, FactsDismissDto, FactsReportListDto, IsbnFactsService } from '../catalog/public/index.js';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';

/**
 * « Fiche à corriger » rows of the guichet (story 15-07): the facts shops reported wrong.
 * « Corriger » fixes them once for everyone (journaled, the slug kept); « Ignorer » closes the
 * reports. A correction desk after the fact: no seller waits for it.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/isbn-facts')
export class IsbnFactsController {
  constructor(private readonly facts: IsbnFactsService) {}

  @Get('reports')
  @ApiOkResponse({ type: FactsReportListDto })
  async reports(): Promise<FactsReportListDto> {
    const rows = await this.facts.openReports();
    return { items: rows.map((row) => ({ ...row, since: row.since.toISOString() })) };
  }

  @Put(':isbn')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Corrected in one transaction: the stored facts and the edition become the owner\'s (`ADMIN`), the work\'s title, author and language change for every edition (slug kept), the open reports CORRECTED, one journal line ISBN_FACTS_CORRECTED' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'ISBN_INVALID; VALIDATION_FAILED: a fact out of its rules, or no reason' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'FACTS_REPORT_NOT_FOUND: no open report for this ISBN' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'FACTS_SAME_AS_OTHER_BOOK: the title and author (normalised) are another work\'s; nothing written' })
  async correct(@CurrentUser() admin: SessionUser, @Param('isbn') isbn: string, @Body() body: FactsCorrectionDto): Promise<void> {
    await this.facts.correct(admin.id, isbn, {
      title: body.title,
      author: body.author,
      publisher: body.publisher ?? null,
      publishedYear: body.publishedYear ?? null,
      pages: body.pages ?? null,
      language: body.language ?? null,
      reason: body.reason,
    });
  }

  @Post(':isbn/dismiss')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Every open report of the ISBN DISMISSED, journaled ISBN_FACTS_REPORT_DISMISSED' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'ISBN_INVALID' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'FACTS_REPORT_NOT_FOUND: no open report for this ISBN' })
  async dismiss(@CurrentUser() admin: SessionUser, @Param('isbn') isbn: string, @Body() body: FactsDismissDto): Promise<void> {
    await this.facts.dismiss(admin.id, isbn, body.reason ?? null);
  }
}
