import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBadRequestResponse, ApiForbiddenResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../audit/public/index.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { HideRequestDto, RequestModeration } from '../requests/public/index.js';

const requestId = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'REQUEST_NOT_FOUND', 'Cette demande est introuvable.'),
});

/** The owner hides a reader's request after the fact (story 11-04, owner decision 7), journaled. No queue. */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/requests')
export class AdminRequestsController {
  constructor(
    private readonly moderation: RequestModeration,
    private readonly audit: AuditService,
  ) {}

  @Post(':id/hide')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Hidden from every list, the shops’ included; journaled with the owner and the reason (hidden twice: one line)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: no reason, or not 3 to 500 characters' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN: not an admin' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'REQUEST_NOT_FOUND' })
  async hide(@Param('id', requestId) id: string, @Body() { reason }: HideRequestDto, @CurrentUser() admin: SessionUser): Promise<void> {
    await this.moderation.hide(id, (tx, request) =>
      this.audit.record(tx, { actorId: admin.id, action: 'REQUEST_HIDDEN', subjectType: 'BookRequest', subjectId: id, reason, before: { title: request.title, hidden: false }, after: { hidden: true } }),
    );
  }
}
