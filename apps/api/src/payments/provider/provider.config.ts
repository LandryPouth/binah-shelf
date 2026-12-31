import { isDevelopmentLike } from '../../common/config/env.js';
import { MMGATE_BASE_URL_DEFAULT, MmgateProvider } from './mmgate.provider.js';
import type { PaymentProvider } from './payment-provider.js';
import { SimulatedProvider } from './simulated.provider.js';

/**
 * The payment provider of this environment (gaps G11, G13), read once at start:
 * - `PAYMENT_PROVIDER=simulated` (the default outside production): the simulated twin, no money.
 *   Refused in production, naming the variable;
 * - `PAYMENT_PROVIDER=mmgate` (the default in production): MMGate v2, which needs
 *   `MMGATE_API_TOKEN`; missing, the API refuses to start, naming it. Outside production a token
 *   alone never reaches MMGate: only `PAYMENT_PROVIDER=mmgate` does (a local `.env` holding the
 *   token moves no money);
 * - anything else is a typo, refused.
 * `MMGATE_BASE_URL` (an https URL) replaces MMGate's base. Errors name variables, never values.
 */
export function createPaymentProvider(env: NodeJS.ProcessEnv = process.env): PaymentProvider {
  const production = !isDevelopmentLike(env);
  const chosen = env.PAYMENT_PROVIDER?.trim().toLowerCase() || (production ? 'mmgate' : 'simulated');
  if (chosen === 'simulated') {
    if (production) throw new Error('PAYMENT_PROVIDER=simulated is for development and tests only: production pays through MMGate (PAYMENT_PROVIDER=mmgate)');
    return new SimulatedProvider();
  }
  if (chosen !== 'mmgate') throw new Error('PAYMENT_PROVIDER must be simulated or mmgate');
  const token = env.MMGATE_API_TOKEN?.trim() ?? '';
  if (!token) throw new Error('MMGATE_API_TOKEN is missing: PAYMENT_PROVIDER=mmgate needs the token of the « binah-api » MMGate user');
  return new MmgateProvider(token, mmgateBaseUrl(env));
}

/** `MMGATE_BASE_URL`, or MMGate's own base; an https URL, else refused. */
export function mmgateBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.MMGATE_BASE_URL?.trim();
  if (!raw) return MMGATE_BASE_URL_DEFAULT;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('MMGATE_BASE_URL is not a URL');
  }
  if (url.protocol !== 'https:') throw new Error('MMGATE_BASE_URL must be an https URL');
  return raw;
}
