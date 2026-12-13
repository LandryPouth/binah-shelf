/** `@binah/translation/server` (story 12-04): the NestJS module, the DeepL adapter and the fake of tests. */
export { DeepLProvider, TranslationProviderError, type DeepLProviderOptions, type DeepLTranslator, type TranslationErrorKind } from "./deepl.provider.js";
export { FakeTranslationProvider, type FakeProviderOptions } from "../testing/fake.provider.js";
export { InMemoryLedger } from "../testing/memory-ledger.js";
export { validateOptions, type TranslationModuleOptions, type TranslationPolicy } from "./options.js";
export { TRANSLATION_ASYNC_OPTIONS_TYPE, TRANSLATION_OPTIONS, TRANSLATION_OPTIONS_TYPE } from "./translation.module-definition.js";
export { TranslationModule } from "./translation.module.js";
export { TranslationService, type FieldEntry } from "./translation.service.js";
