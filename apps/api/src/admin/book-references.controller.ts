import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { SellerEditionsDto } from '../catalog/public/index.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { BookReferenceReviewService } from './book-reference-review.service.js';
import {
  CorrectReferenceDto,
  DecidedReferenceDto,
  MergeReferenceDto,
  ReferenceDetailDto,
  ReferenceQueueDto,
  RefuseReferenceDto,
} from './book-references.dto.js';

/** A route id that is not a UUID: the same 404 as an unknown one, in the API's shape. */
const referenceId = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'REFERENCE_NOT_FOUND', 'Cette fiche livre est introuvable.'),
});

const OWN = 'OWN_REFERENCE: proposed by the admin’s own shop, another admin decides it';
const CONFLICTS = 'NOT_PENDING (already approved, refused or merged, or the catalogue’s own edition); DECISION_CROSSED (another decision touched the same works at the same instant)';

/**
 * The guichet's « Fiches livres » (story 04-05): the references sellers proposed (04-04), and
 * the four decisions, each in one transaction with its journal line (décidé par l'humain le 02/12).
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/book-references')
export class BookReferencesController {
  constructor(private readonly review: BookReferenceReviewService) {}

  @Get()
  @ApiOkResponse({ type: ReferenceQueueDto })
  async list(@CurrentUser() admin: SessionUser): Promise<ReferenceQueueDto> {
    return this.review.queue(admin);
  }

  @Get('merge-targets')
  @ApiQuery({ name: 'q', description: 'A title, an author or an ISBN' })
  @ApiOkResponse({ type: SellerEditionsDto, description: 'Approved editions of approved works only, the most relevant first' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'INVALID_QUERY' })
  async mergeTargets(@Query('q') q: unknown): Promise<SellerEditionsDto> {
    return { items: await this.review.mergeTargets(q) };
  }

  @Get(':id')
  @ApiOkResponse({ type: ReferenceDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'REFERENCE_NOT_FOUND (unknown, or the catalogue’s own edition)' })
  detail(@Param('id', referenceId) id: string, @CurrentUser() admin: SessionUser): Promise<ReferenceDetailDto> {
    return this.review.detail(id, admin);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DecidedReferenceDto, description: '« Valider » / « Garder séparée »: approved with its work, its waiting copies public, journaled' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: OWN })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'REFERENCE_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: CONFLICTS })
  approve(@Param('id', referenceId) id: string, @CurrentUser() admin: SessionUser): Promise<DecidedReferenceDto> {
    return this.review.approve(id, admin);
  }

  @Post(':id/correct')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DecidedReferenceDto, description: '« Corriger puis valider »: the fields changed, then approved; before and after journaled' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; ISBN_INVALID; NOTHING_TO_CORRECT (no field changes)' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: OWN })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'REFERENCE_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: `${CONFLICTS}; ISBN_EXISTS (\`details.editionId\` and \`details.status\`: an approved one, merge instead; a pending one, decide it first); WORK_APPROVED (the work of « une autre édition » is not corrected here)` })
  correct(@Param('id', referenceId) id: string, @Body() dto: CorrectReferenceDto, @CurrentUser() admin: SessionUser): Promise<DecidedReferenceDto> {
    return this.review.correct(id, admin, dto);
  }

  @Post(':id/merge')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DecidedReferenceDto, description: '« Fusionner »: the copies follow, the pending reference is folded in, journaled, the shop emailed' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: OWN })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'REFERENCE_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: `${CONFLICTS}; MERGE_TARGET_NOT_APPROVED (unknown, gone or not approved); WORK_APPROVED (WORK level for « une autre édition »); WORK_HAS_EDITIONS (the pending work holds another edition)` })
  merge(@Param('id', referenceId) id: string, @Body() dto: MergeReferenceDto, @CurrentUser() admin: SessionUser): Promise<DecidedReferenceDto> {
    return this.review.merge(id, admin, dto.level, dto.targetId);
  }

  @Post(':id/refuse')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DecidedReferenceDto, description: 'Refused with its reason, its ISBN given back, its copies drafted, journaled, the shop emailed' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: no reason, or not 10 to 500 characters' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: OWN })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'REFERENCE_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: CONFLICTS })
  refuse(@Param('id', referenceId) id: string, @Body() dto: RefuseReferenceDto, @CurrentUser() admin: SessionUser): Promise<DecidedReferenceDto> {
    return this.review.refuse(id, admin, dto.reason);
  }
}
