import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiConflictResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { CallbackRequestListDto, PhoneCallbacks } from '../phone-verification/public/index.js';

const requestId = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'CALLBACK_NOT_FOUND', 'Cette demande de rappel est introuvable.'),
});

/** « Rappel demandé » rows of the guichet (story 03-04): « Appeler » shows the full number, « Fait » closes it. */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/callback-requests')
export class CallbackRequestsController {
  constructor(private readonly callbacks: PhoneCallbacks) {}

  @Get()
  @ApiOkResponse({ type: CallbackRequestListDto })
  async list(): Promise<CallbackRequestListDto> {
    return { items: await this.callbacks.open() };
  }

  @Post(':id/done')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Closed, the admin journaled' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'CALLBACK_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'CALLBACK_CLOSED: already done, or replaced by a newer request' })
  async done(@Param('id', requestId) id: string, @CurrentUser() admin: SessionUser): Promise<void> {
    await this.callbacks.markDone(id, admin);
  }
}
