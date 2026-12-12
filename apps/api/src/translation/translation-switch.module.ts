import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { TranslationSwitchService } from './translation-switch.service.js';

/**
 * The owner's switch (story 12-05), in its own module so the translator's options and the desk
 * share one instance (one cache, updated at once by a change).
 */
@Module({ imports: [AuditModule], providers: [TranslationSwitchService], exports: [TranslationSwitchService] })
export class TranslationSwitchModule {}
