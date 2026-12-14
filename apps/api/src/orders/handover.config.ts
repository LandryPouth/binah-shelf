import { randomBytes } from 'node:crypto';
import { isDevelopmentLike } from '../common/mail/dev-mail-sender.js';

const MIN_LENGTH = 32;

/** Development and tests: one random key per process, never written anywhere. */
let processKey: string | null = null;

/**
 * The key of the handover codes (story 09-01), from `HANDOVER_CODE_SECRET`. Read once when the
 * API starts. Outside development and tests, a missing or short value refuses the start (like
 * the payment settings), and the message names the variable, never a value. In development and
 * tests without it, a random key made once per process: the codes hold while the API runs and
 * no key ever lives in the repository.
 */
export function handoverCodeSecret(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.HANDOVER_CODE_SECRET?.trim() ?? '';
  if (!raw) {
    if (isDevelopmentLike(env)) return (processKey ??= randomBytes(32).toString('hex'));
    throw new Error('HANDOVER_CODE_SECRET is missing: set it in the API environment (the handover codes need it outside development)');
  }
  if (raw.length < MIN_LENGTH) throw new Error(`HANDOVER_CODE_SECRET must be at least ${MIN_LENGTH} characters long`);
  return raw;
}
