import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { HomeDto } from './home.dto.js';
import { PageLangQueryDto } from './search.dto.js';
import { HOME_MAX_AGE_S, HomeService } from './home.service.js';

@ApiTags('home')
@Controller('home')
export class HomeController {
  constructor(private readonly homeService: HomeService) {}

  /**
   * Public, the same answer for everyone of a language (`?lang=`), reused 60 s by the browser, any shared cache
   * (`s-maxage`) and this process (`HomeService.cached`). Not throttled: the web server asks
   * it for every visitor from one address, and a burst costs the database one read a minute.
   */
  @Get()
  @SkipThrottle()
  @Header('Cache-Control', `public, max-age=${HOME_MAX_AGE_S}, s-maxage=${HOME_MAX_AGE_S}`)
  @ApiOkResponse({ type: HomeDto, description: 'Cached for 60 s (Cache-Control, shared caches included). Not rate-limited.' })
  @ApiServiceUnavailableResponse({ description: '`HOME_TOO_SLOW`: the database stopped the home at its time limit', type: ApiErrorDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: '`VALIDATION_FAILED`: a language other than fr or en, or an unknown field' })
  home(@Query() query: PageLangQueryDto): Promise<HomeDto> {
    return this.homeService.cached(Date.now(), query.lang);
  }
}
