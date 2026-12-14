import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { Roles } from '../identity/public/index.js';
import { IdeaListDto, IdeasQueryDto, IdeaUnreadCountDto } from './ideas.dto.js';
import { IdeasService } from './ideas.service.js';

const ideaId = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'IDEA_NOT_FOUND', 'Cette idée est introuvable.'),
});

/** « Idées » of the guichet (story 10-01): the owner reads and marks read. No reply. */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/ideas')
export class AdminIdeasController {
  constructor(private readonly ideas: IdeasService) {}

  @Get()
  @ApiOkResponse({ type: IdeaListDto })
  async list(@Query() query: IdeasQueryDto): Promise<IdeaListDto> {
    return this.ideas.list(query.state ?? 'all');
  }

  /** The tab count of every guichet page: a count, never the list (review 10-01). */
  @Get('unread-count')
  @ApiOkResponse({ type: IdeaUnreadCountDto })
  async unreadCount(): Promise<IdeaUnreadCountDto> {
    return { unreadCount: await this.ideas.unreadCount() };
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Read (again: nothing changes)' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'IDEA_NOT_FOUND' })
  async markRead(@Param('id', ideaId) id: string): Promise<void> {
    await this.ideas.markRead(id.toLowerCase());
  }
}
