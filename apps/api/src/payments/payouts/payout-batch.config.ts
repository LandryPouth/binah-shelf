/** The switch of the 10:00 batch's boot token. */
export const PAYOUT_BATCH_CONFIG = Symbol('PAYOUT_BATCH_CONFIG');

export type PayoutBatchConfig = { enabled: boolean };

/**
 * `PAYOUT_BATCH_ENABLED` (story 08-06): `false` stops the batch alone, for a rollback; unset or
 * `true`, it runs. Read once at start; anything else is refused, never read as « on ».
 */
export function payoutBatchConfig(env: NodeJS.ProcessEnv = process.env): PayoutBatchConfig {
  const said = env.PAYOUT_BATCH_ENABLED?.trim() ?? '';
  if (said !== '' && said !== 'true' && said !== 'false') throw new Error('PAYOUT_BATCH_ENABLED must be true or false');
  return { enabled: said !== 'false' };
}
