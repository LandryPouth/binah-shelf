/** `@binah/translation` core (story 12-04): framework-free — no NestJS, React, Prisma or network client. */
export { DEFAULT_TIMEOUT_MS, MAX_TEXTS_PER_CALL, SCHEMA_VERSION, localize, type LocalizeDeps } from "./core/localize.js";
export { baseLanguage, memoryKey, normalise, nothingToTranslate, type MemoryKeyParts } from "./core/normalise.js";
export {
  silentLogger,
  systemClock,
  type Clock,
  type Logger,
  type MemoryEntry,
  type ProviderResult,
  type TranslateRequest,
  type TranslationProvider,
  type TranslationStore,
} from "./core/ports.js";
export { TRANSLATED_STATUSES, isTranslated, type Localized, type LocalizeEntry, type TranslationStatus } from "./core/types.js";
