import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import {
  RefuseStoreChangeDto,
  StoreChangeDetailDto,
  StoreChangeQueueDto,
  StoreChangeRequestDto,
  StoreChangeRequestsService,
} from '../shops/public/index.js';

/** A route id that is not a UUID: the same 404 as an unknown one, in the API's shape. */
const requestId = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'CHANGE_NOT_FOUND', 'Cette demande de modification est introuvable.'),
});

const OWN = 'OWN_REQUEST: a request on the admin’s own shop, another admin decides it';

/**
 * The guichet's change requests (story 03-07): « Modification · <shop> », the diff and the
 * reason, « Valider » or « Refuser » with a reason.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/store-change-requests')
export class StoreChangeRequestsController {
  constructor(private readonly changes: StoreChangeRequestsService) {}

  @Get()
  @ApiOkResponse({ type: StoreChangeQueueDto, description: 'The pending requests, oldest first' })
  async list(@CurrentUser() admin: SessionUser): Promise<StoreChangeQueueDto> {
    return { items: await this.changes.queue(admin) };
  }

  @Get(':id')
  @ApiOkResponse({ type: StoreChangeDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'CHANGE_NOT_FOUND' })
  detail(@Param('id', requestId) id: string, @CurrentUser() admin: SessionUser): Promise<StoreChangeDetailDto> {
    return this.changes.detail(id, admin);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: StoreChangeRequestDto, description: 'Approved: the values are live, journaled, the seller emailed' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: OWN })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'CHANGE_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'NOT_PENDING (decided, or cancelled by the seller); CHANGE_INVALID (values the storefront rules no longer allow: refuse it)' })
  approve(@Param('id', requestId) id: string, @CurrentUser() admin: SessionUser): Promise<StoreChangeRequestDto> {
    return this.changes.approve(id, admin);
  }

  @Post(':id/refuse')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: StoreChangeRequestDto, description: 'Refused with its reason, journaled, the seller emailed; the shop untouched' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: no reason, or not 10 to 500 characters' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: OWN })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'CHANGE_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'NOT_PENDING (decided, or cancelled by the seller)' })
  refuse(@Param('id', requestId) id: string, @Body() dto: RefuseStoreChangeDto, @CurrentUser() admin: SessionUser): Promise<StoreChangeRequestDto> {
    return this.changes.refuse(id, admin, dto.reason);
  }
}
