import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Readiness for the host and uptime checks: the API answers and its database too. */
@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @HealthCheck({ swaggerDocumentation: false })
  @ApiOkResponse({ description: 'The API and its database answer' })
  @ApiServiceUnavailableResponse({
    description: 'The database does not answer',
    type: ApiErrorDto,
  })
  check() {
    return this.health.check([
      () => this.database.pingCheck('database', this.prisma, { timeout: 1500 }),
    ]);
  }
}
