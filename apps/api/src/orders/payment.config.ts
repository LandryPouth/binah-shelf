/*
 * What a payment sets on the order (story 07-06): the seller's answer deadline,
 * `ORDER_ACCEPT_HOURS` (2 by default, 1–48). A value out of range is refused when the API starts,
 * never read as the default silently. The rates are `pricing`'s, kept at the order's creation (08-03).
 */
export const ORDER_ACCEPT_HOURS_DEFAULT = 2;

function whole(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number, unit: string): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < min || value > max) throw new Error(`${name} must be a whole number of ${unit} from ${min} to ${max}`);
  return value;
}

/** The hours a shop has to accept a paid order, from `ORDER_ACCEPT_HOURS`. Throws on a bad value. */
export const orderAcceptHours = (env: NodeJS.ProcessEnv = process.env): number => whole(env, 'ORDER_ACCEPT_HOURS', ORDER_ACCEPT_HOURS_DEFAULT, 1, 48, 'hours');
