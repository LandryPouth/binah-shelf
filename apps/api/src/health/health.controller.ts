import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { DatabaseProbe } from './database-probe.js';

/**
 * For the host and uptime checks (story 13-05): `/health` says the API answers, without touching
 * the database; `?deep=1` says its database answers too.
 */
@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicators: HealthIndicatorService,
    private readonly database: DatabaseProbe,
  ) {}

  @Get()
  @HealthCheck({ swaggerDocumentation: false })
  @ApiQuery({ name: 'deep', required: false, enum: ['1'], description: '1: check the database too (1 s at most)' })
  @ApiOkResponse({ description: 'The API answers (and its database, with deep=1)' })
  @ApiServiceUnavailableResponse({
    description: 'With deep=1: the database does not answer',
    type: ApiErrorDto,
  })
  check(@Query('deep') deep?: string) {
    return this.health.check(deep === '1' ? [() => this.databaseStatus()] : []);
  }

  private async databaseStatus() {
    const indicator = this.indicators.check('database');
    return (await this.database.isUp()) ? indicator.up() : indicator.down();
  }
}
