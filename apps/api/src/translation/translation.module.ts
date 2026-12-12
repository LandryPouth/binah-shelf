import { TranslationModule } from '@binah/translation/server';
import { Logger, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ContentTranslation } from './content-translation.js';
import { PrismaTranslationStore } from './prisma-translation.store.js';
import { TRANSLATION_POLICY, createTranslationProvider } from './translation.config.js';

const logger = new Logger('Translation');

/**
 * The host of `@binah/translation` (story 12-04): the provider this environment allows, the
 * memory in Postgres, the API's policy. Imported by the modules that localise a read
 * (`catalog`), through `translation/public`. Its logs carry hashes, languages, lengths and
 * statuses, never a text.
 */
@Module({
  imports: [
    TranslationModule.forRootAsync({
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => ({
        provider: createTranslationProvider(),
        store: new PrismaTranslationStore(prisma),
        policy: TRANSLATION_POLICY,
        logger: { warn: (message: string, meta?: Record<string, unknown>) => logger.warn(meta ? { message, ...meta } : message) },
      }),
    }),
  ],
  providers: [ContentTranslation],
  exports: [ContentTranslation],
})
export class ContentTranslationModule {}
