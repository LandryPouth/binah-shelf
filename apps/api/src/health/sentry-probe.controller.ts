import { Controller, Get, NotFoundException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';

/**
 * An error thrown on purpose, to check on the preview that Sentry receives it with a readable
 * stack (story 13-05). A 404 everywhere else; the preview keeps the dev routes closed, so this one
 * has its own gate. It counts against the request limits like any route.
 */
@ApiExcludeController()
@Controller('health/sentry-probe')
export class SentryProbeController {
  @Get()
  probe(): never {
    if (process.env.SENTRY_ENVIRONMENT !== 'preview') throw new NotFoundException();
    throw new Error('Sentry probe');
  }
}
