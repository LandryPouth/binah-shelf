import { Module } from "@nestjs/common";
import { TranslationConfigurableModule } from "./translation.module-definition.js";
import { TranslationService } from "./translation.service.js";

/**
 * The translation module (story 12-04): `TranslationModule.forRootAsync({ useFactory → { provider,
 * store, policy } })`. Its options are checked when the application starts: a missing policy
 * stops it. The host (the API's `translation` module) gives the provider, the store and the policy.
 */
@Module({
  providers: [TranslationService],
  exports: [TranslationService],
})
export class TranslationModule extends TranslationConfigurableModule {}
