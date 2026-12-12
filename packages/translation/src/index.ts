/** `@binah/translation` core (story 12-04): framework-free — no NestJS, React, Prisma or network client. */
export { DEFAULT_TIMEOUT_MS, FAILED_RESTORE_PAUSE_MS, MAX_TEXTS_PER_CALL, SCHEMA_VERSION, UNKNOWN_AUTHOR, localize, type FailedRestores, type InFlight, type InFlightResult, type LocalizeDeps } from "./core/localize.js";
export { DEFAULT_MAX_REQUEST_BYTES, requestBytes, splitIntoBatches, type BatchLimits } from "./core/batches.js";
export { PendingCosts, utcDay, withinBudget, type Budget, type PlannedCost, type UsageToday } from "./core/budgets.js";
export { Circuit, failureKind, startOfNextMonthUtc, type CircuitOptions, type CircuitState, type FailureKind } from "./core/circuit.js";
export { PROTECTED_TAG, onlyProtected, protect, restore, type Protected } from "./core/protect.js";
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
  type UsageLedger,
  type UsageRow,
} from "./core/ports.js";
export { TRANSLATED_STATUSES, isTranslated, type Localized, type LocalizeEntry, type TranslationStatus } from "./core/types.js";
