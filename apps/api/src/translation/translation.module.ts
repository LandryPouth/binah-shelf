import { TranslationModule } from '@binah/translation/server';
import { Logger, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ContentTranslation } from './content-translation.js';
import { PrismaTranslationStore } from './prisma-translation.store.js';
import { PrismaUsageLedger } from './prisma-usage-ledger.js';
import { TranslationDesk } from './translation-desk.js';
import { TranslationSwitchModule } from './translation-switch.module.js';
import { TranslationSwitchService } from './translation-switch.service.js';
import { TRANSLATION_POLICY, createTranslationProvider, screenContact, translationBudget } from './translation.config.js';

const logger = new Logger('Translation');

/**
 * The host of `@binah/translation` (stories 12-04, 12-05): the provider this environment allows,
 * the memory and the register in Postgres, the API's policy with its daily budgets, the owner's
 * switch, and the anti-contact guard as a screen (a flagged text is never sent). Imported by the modules that localise a read (`catalog`) and by `admin` (the desk),
 * through `translation/public`. Its logs carry hashes, languages, lengths, authors and
 * statuses, never a text.
 */
@Module({
  imports: [
    TranslationSwitchModule,
    TranslationModule.forRootAsync({
      imports: [TranslationSwitchModule],
      inject: [PrismaService, TranslationSwitchService],
      useFactory: (prisma: PrismaService, switches: TranslationSwitchService) => {
        const { appDailyCharacters, authorDailyCharacters } = translationBudget();
        return {
          provider: createTranslationProvider(),
          store: new PrismaTranslationStore(prisma),
          usage: new PrismaUsageLedger(prisma),
          enabled: () => switches.isEnabled(),
          screen: screenContact,
          policy: { ...TRANSLATION_POLICY, budget: { appDailyCharacters, authorDailyCharacters } },
          logger: { warn: (message: string, meta?: Record<string, unknown>) => logger.warn(meta ? { message, ...meta } : message) },
        };
      },
    }),
  ],
  providers: [ContentTranslation, TranslationDesk],
  exports: [ContentTranslation, TranslationDesk],
})
export class ContentTranslationModule {}
