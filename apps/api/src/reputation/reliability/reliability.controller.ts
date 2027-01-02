import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../../common/errors/api-error.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../../identity/public/index.js';
import { NoBodyGuard } from './no-body.guard.js';
import { NoFieldsDto, ReliabilityDto } from './reliability.dto.js';
import { ReliabilityService } from './reliability.service.js';

/** « Ma fiabilité » of the reader (story 18-01): their own facts, no one else's. */
@ApiTags('reliability')
@Controller('me/reliability')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class ReliabilityController {
  constructor(private readonly reliability: ReliabilityService) {}

  @Get()
  @UseGuards(NoBodyGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ReliabilityDto, description: 'The reader’s own level, counted orders and faults; `Cache-Control: no-store`' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: the route takes no parameter' })
  mine(@CurrentUser() user: SessionUser, @Query() _query: NoFieldsDto): Promise<ReliabilityDto> {
    return this.reliability.mine(user.id);
  }
}
