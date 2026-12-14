import { Controller, Get, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiForbiddenResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { JournalPageDto, JournalQueryDto } from './journal.dto.js';
import { JournalService } from './journal.service.js';

/** « Journal » of the guichet (story 10-02): who did what, when, why, before and after. Read only. */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/journal')
export class JournalController {
  constructor(private readonly journal: JournalService) {}

  @Get()
  @ApiOkResponse({ type: JournalPageDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: an unknown kind, subject or cursor' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN: not an admin' })
  async page(@CurrentUser() viewer: SessionUser, @Query() query: JournalQueryDto): Promise<JournalPageDto> {
    return this.journal.page(viewer, query);
  }
}
