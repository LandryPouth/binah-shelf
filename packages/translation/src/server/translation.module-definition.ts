import { ConfigurableModuleBuilder } from "@nestjs/common";
import type { TranslationModuleOptions } from "./options.js";

/** `forRoot` / `forRootAsync`, and the token the options are provided under. */
export const {
  ConfigurableModuleClass: TranslationConfigurableModule,
  MODULE_OPTIONS_TOKEN: TRANSLATION_OPTIONS,
  OPTIONS_TYPE: TRANSLATION_OPTIONS_TYPE,
  ASYNC_OPTIONS_TYPE: TRANSLATION_ASYNC_OPTIONS_TYPE,
} = new ConfigurableModuleBuilder<TranslationModuleOptions>().setClassMethodName("forRoot").build();
