/*
 * What a payment copies on the order (story 07-06): the seller's answer deadline,
 * `ORDER_ACCEPT_HOURS` (2 by default, 1–48), and the platform's commission,
 * `COMMISSION_RATE_BPS` in basis points (1 000 = 10 % by default, rule A1; 0–10 000). A value out
 * of range is refused when the API starts, never read as the default silently. The admin setting of
 * the rate is epic 10's.
 */
export const ORDER_ACCEPT_HOURS_DEFAULT = 2;
export const COMMISSION_RATE_BPS_DEFAULT = 1000;

function whole(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number, unit: string): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < min || value > max) throw new Error(`${name} must be a whole number of ${unit} from ${min} to ${max}`);
  return value;
}

/** The hours a shop has to accept a paid order, from `ORDER_ACCEPT_HOURS`. Throws on a bad value. */
export const orderAcceptHours = (env: NodeJS.ProcessEnv = process.env): number => whole(env, 'ORDER_ACCEPT_HOURS', ORDER_ACCEPT_HOURS_DEFAULT, 1, 48, 'hours');

/** The commission rate copied at payment, from `COMMISSION_RATE_BPS`. Throws on a bad value. */
export const commissionRateBps = (env: NodeJS.ProcessEnv = process.env): number =>
  whole(env, 'COMMISSION_RATE_BPS', COMMISSION_RATE_BPS_DEFAULT, 0, 10_000, 'basis points');
