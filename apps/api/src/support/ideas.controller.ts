import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCreatedResponse, ApiTags, ApiTooManyRequestsResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { IdeaSentDto, PostIdeaDto } from './ideas.dto.js';
import { IdeasService } from './ideas.service.js';

/** « Une idée ? » (story 10-01): any signed-in account, 5 a day. */
@ApiTags('support')
@Controller('ideas')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class IdeasController {
  constructor(private readonly ideas: IdeasService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @PerUserLimit('perUserIdea')
  @ApiCreatedResponse({ type: IdeaSentDto, description: 'Saved; the same text again within a minute answers the same idea' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: text of 10 to 1 000 characters, page a path of the site' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: 5 ideas a day per account' })
  async send(@CurrentUser() user: SessionUser, @Body() body: PostIdeaDto): Promise<IdeaSentDto> {
    return this.ideas.send(user, body.text, body.page ?? null);
  }
}
