import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { DiscoverDto } from './discover.dto.js';
import { PageLangQueryDto } from './search.dto.js';
import { DISCOVER_MAX_AGE_S, DiscoverService } from './discover.service.js';

@ApiTags('discover')
@Controller('discover')
export class DiscoverController {
  constructor(private readonly discover: DiscoverService) {}

  /**
   * Public, the same answer for everyone of a language (`?lang=`), reused 60 s like the home (story 16-03): the browser,
   * shared caches and this process. Not throttled: a burst costs the database one read a minute.
   */
  @Get()
  @SkipThrottle()
  @Header('Cache-Control', `public, max-age=${DISCOVER_MAX_AGE_S}, s-maxage=${DISCOVER_MAX_AGE_S}`)
  @ApiOkResponse({ type: DiscoverDto, description: 'Cached for 60 s (Cache-Control, shared caches included). Not rate-limited.' })
  @ApiServiceUnavailableResponse({ description: '`DISCOVER_TOO_SLOW`: the database stopped the shelves at their time limit', type: ApiErrorDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: '`VALIDATION_FAILED`: a language other than fr or en, or an unknown field' })
  shelves(@Query() query: PageLangQueryDto): Promise<DiscoverDto> {
    return this.discover.cached(Date.now(), query.lang);
  }
}
