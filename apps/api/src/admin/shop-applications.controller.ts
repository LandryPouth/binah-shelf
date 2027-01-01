import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import {
  ApproveShopDto,
  RefuseShopDto,
  RequestShopChangesDto,
  ReviewedShopDto,
  SetShopCheckDto,
  ShopApplicationDetailDto,
  ShopApplicationListDto,
  ShopApplicationsQueryDto,
  ShopCheck,
  ShopChecksDto,
  ShopReviewService,
} from '../shops/public/index.js';

/** A route id that is not a UUID: the same 404 as an unknown one, in the API's shape. */
const shopId = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'APPLICATION_NOT_FOUND', 'Cette demande de boutique est introuvable.'),
});

const checkParam = new ParseEnumPipe(ShopCheck, {
  exceptionFactory: () =>
    new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Certaines informations envoyées sont invalides.', [
      { field: 'check', rules: ['isEnum'] },
    ]),
});

const OWN = 'OWN_APPLICATION: the admin’s own application, another admin decides it';
const CONFLICTS = 'NOT_PENDING (already reviewed, or not sent)';

/**
 * The guichet's shop applications (story 03-01: the queue and approval; story 03-04: the
 * detail, refusal, change requests and the checks). Every decision is refused on the admin's
 * own application (décidé par l'humain le 02/12).
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/shop-applications')
export class ShopApplicationsController {
  constructor(private readonly review: ShopReviewService) {}

  @Get()
  @ApiOkResponse({ type: ShopApplicationListDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: an unknown status' })
  async list(@Query() query: ShopApplicationsQueryDto, @CurrentUser() admin: SessionUser): Promise<ShopApplicationListDto> {
    return { items: await this.review.queue(query.status ?? 'PENDING', admin) };
  }

  @Get(':id')
  @ApiOkResponse({ type: ShopApplicationDetailDto, description: 'Every field, the owner, the full number, the checks and the history' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'APPLICATION_NOT_FOUND' })
  detail(@Param('id', shopId) id: string, @CurrentUser() admin: SessionUser): Promise<ShopApplicationDetailDto> {
    return this.review.detail(id, admin);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: ReviewedShopDto, description: 'Approved: the shop is public, its owner a seller, emailed' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: a note too long or with a hidden character' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: OWN })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'APPLICATION_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: `${CONFLICTS}; OWNER_GONE (account deleted); PHONE_IN_USE; OWNER_NAME_CHANGED: not the applicant’s name the desk showed (\`ownerName\`)` })
  approve(@Param('id', shopId) id: string, @Body() dto: ApproveShopDto, @CurrentUser() admin: SessionUser): Promise<ReviewedShopDto> {
    return this.review.approve(id, admin, dto.note ?? null, dto.ownerName);
  }

  @Post(':id/refuse')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: ReviewedShopDto, description: 'Refused with its reason, journaled, the owner emailed' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: no reason, or not 10 to 500 characters' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: OWN })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'APPLICATION_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: CONFLICTS })
  refuse(@Param('id', shopId) id: string, @Body() dto: RefuseShopDto, @CurrentUser() admin: SessionUser): Promise<ReviewedShopDto> {
    return this.review.refuse(id, admin, dto.reason);
  }

  @Post(':id/request-changes')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: ReviewedShopDto, description: 'Sent back to its owner with the note, journaled, emailed' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: no note, or not 10 to 500 characters' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: OWN })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'APPLICATION_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: `${CONFLICTS}; OWNER_GONE (account deleted)` })
  requestChanges(
    @Param('id', shopId) id: string,
    @Body() dto: RequestShopChangesDto,
    @CurrentUser() admin: SessionUser,
  ): Promise<ReviewedShopDto> {
    return this.review.requestChanges(id, admin, dto.note);
  }

  @Put(':id/checks/:check')
  @ApiParam({ name: 'check', enum: Object.values(ShopCheck), enumName: 'ShopCheck' })
  @ApiOkResponse({ type: ShopChecksDto, description: 'The checks of the application, with who ticked them and when' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; CHECK_NOT_APPLICABLE (another kind of shop)' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: OWN })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'APPLICATION_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: CONFLICTS })
  async setCheck(
    @Param('id', shopId) id: string,
    @Param('check', checkParam) check: ShopCheck,
    @Body() dto: SetShopCheckDto,
    @CurrentUser() admin: SessionUser,
  ): Promise<ShopChecksDto> {
    return { checks: await this.review.setCheck(id, admin, check, dto.seen) };
  }
}
