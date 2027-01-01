import { isDevelopmentLike } from '../../common/config/env.js';
import type { PaymentProvider } from '../provider/payment-provider.js';

/**
 * Over this in 24 h, all kinds together, the gate stops (story 08-14). The owner's limit: the variable
 * may lower it, never raise it; raised here, on purpose.
 */
const DAILY_MAX_XAF = 1_000_000;

export type MoneyOutConfig = { enabled: boolean; dailyMaxXaf: number };

/** The Nest token of the environment's switch, read once at start. */
export const MONEY_OUT_CONFIG = Symbol('MONEY_OUT_CONFIG');

/**
 * Whether money may leave here (story 08-14). `MONEY_OUT` is `on` or `off`; unset, it is on in
 * development and tests with the simulated provider only, off in every other case. Off, `queue`
 * still writes and statuses are still read, but no `disburse` leaves. Errors name variables, never values.
 */
export function moneyOutConfig(provider: PaymentProvider['name'], env: NodeJS.ProcessEnv = process.env): MoneyOutConfig {
  const said = env.MONEY_OUT?.trim() ?? '';
  if (said !== '' && said !== 'on' && said !== 'off') throw new Error('MONEY_OUT must be on or off');
  const enabled = said === '' ? isDevelopmentLike(env) && provider === 'simulated' : said === 'on';
  const max = env.MONEY_OUT_DAILY_MAX_XAF?.trim() ?? '';
  if (max !== '' && !/^\d{1,12}$/.test(max)) throw new Error('MONEY_OUT_DAILY_MAX_XAF must be a whole number of francs');
  // A limit of 0 would hold every row, each then to be resumed by hand: the pause is the switch.
  if (max !== '' && Number(max) === 0) throw new Error('MONEY_OUT_DAILY_MAX_XAF must be above 0: MONEY_OUT=off is the pause');
  if (Number(max) > DAILY_MAX_XAF) throw new Error(`MONEY_OUT_DAILY_MAX_XAF must be at most ${DAILY_MAX_XAF}`);
  return { enabled, dailyMaxXaf: max === '' ? DAILY_MAX_XAF : Number(max) };
}
