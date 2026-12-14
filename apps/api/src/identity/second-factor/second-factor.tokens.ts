import type { FactoryProvider } from '@nestjs/common';
import { readSecondFactorKey } from './second-factor-secrets.js';

/** Injection token of the 32-byte `SECOND_FACTOR_KEY`, read at startup (story 10-07). */
export const SECOND_FACTOR_KEY = Symbol('SECOND_FACTOR_KEY');

/**
 * The key's provider, built eagerly when the module compiles: the API does not start in
 * production without SECOND_FACTOR_KEY (story 10-07, AC8).
 */
export const secondFactorKeyProvider: FactoryProvider<Buffer> = {
  provide: SECOND_FACTOR_KEY,
  useFactory: () => readSecondFactorKey(),
};
