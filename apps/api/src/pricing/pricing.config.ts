/*
 * The default rates of « Frais de service » (story 08-03), in basis points, from the API's env: they
 * apply while the owner has saved none in the guichet (story 08-12): `COMMISSION_RATE_BPS` (our commission, rule A1) and
 * `PROVIDER_FEE_BPS` (MMGate's fee, 0 until its real fees are read). A value out of its range or
 * off its step is refused when the API starts, never read as the default silently. By default the
 * reader pays the whole fee (rule A3).
 */
export const COMMISSION_RATE_BPS_DEFAULT = 1000;
export const PROVIDER_FEE_BPS_DEFAULT = 0;
export const BUYER_SHARE_BPS_DEFAULT = 10_000;

function rate(env: NodeJS.ProcessEnv, name: string, fallback: number, max: number, step: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value > max || value % step !== 0) throw new Error(`${name} must be a whole number of basis points from 0 to ${max}, in steps of ${step}`);
  return value;
}

export const commissionRateBps = (env: NodeJS.ProcessEnv = process.env): number => rate(env, 'COMMISSION_RATE_BPS', COMMISSION_RATE_BPS_DEFAULT, 3000, 50);

export const providerFeeBps = (env: NodeJS.ProcessEnv = process.env): number => rate(env, 'PROVIDER_FEE_BPS', PROVIDER_FEE_BPS_DEFAULT, 1500, 10);
