import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { DatabaseProbe } from './database-probe.js';
import { HealthController } from './health.controller.js';
import { SentryProbeController } from './sentry-probe.controller.js';

@Module({
  imports: [TerminusModule],
  controllers: [HealthController, SentryProbeController],
  providers: [{ provide: DatabaseProbe, useFactory: () => new DatabaseProbe(process.env.DATABASE_URL ?? '') }],
})
export class HealthModule {}
