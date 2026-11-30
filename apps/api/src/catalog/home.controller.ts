import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { HomeDto } from './home.dto.js';
import { HomeService } from './home.service.js';

/** Seconds the home's data may be reused: the same for every visitor (it holds no user data). */
export const HOME_MAX_AGE_S = 60;

@ApiTags('home')
@Controller('home')
export class HomeController {
  constructor(private readonly homeService: HomeService) {}

  /** Public, throttled like every route (global guard), the same answer for everyone. */
  @Get()
  @Header('Cache-Control', `public, max-age=${HOME_MAX_AGE_S}`)
  @ApiOkResponse({ type: HomeDto, description: 'Cached for 60 s (Cache-Control)' })
  home(): Promise<HomeDto> {
    return this.homeService.home();
  }
}
