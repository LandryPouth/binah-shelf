import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt } from 'node:crypto';

/**
 * The second factor's secrets (story 10-07): the key from the environment, the TOTP secret
 * sealed at rest with AES-256-GCM, and the recovery codes kept only as peppered hashes.
 */
const KEY_BYTES = 32;
const IV_BYTES = 12;
/** Only for development and tests: production refuses to start without its own key. */
const DEV_KEY = Buffer.alloc(KEY_BYTES, 'binah-dev-only-second-factor-key');

/** No 0/O, 1/I/L: a code read from paper is typed right the first time. */
export const RECOVERY_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const RECOVERY_CODE_LENGTH = 10;
export const RECOVERY_CODE_COUNT = 10;

export interface SealedSecret {
  ciphertext: Buffer;
  iv: Buffer;
}

/** `SECOND_FACTOR_KEY` (32 bytes, base64); development and tests fall back to a fixed test key. */
export function readSecondFactorKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const text = env.SECOND_FACTOR_KEY?.trim();
  if (!text) {
    if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') return DEV_KEY;
    throw new Error('SECOND_FACTOR_KEY is missing: set 32 random bytes in base64 in the API environment (openssl rand -base64 32)');
  }
  const key = Buffer.from(text, 'base64');
  if (key.length !== KEY_BYTES) throw new Error('SECOND_FACTOR_KEY must be 32 bytes in base64 (openssl rand -base64 32)');
  return key;
}

/**
 * Bound to its account (review 4, P3): the account id is the GCM additional data, so a sealed
 * secret copied onto another account's row never opens.
 */
const boundTo = (userId: string) => Buffer.from(`binah-second-factor:${userId}`);

/** Ciphertext with its 16-byte GCM tag appended, and the fresh IV. */
export function sealSecret(key: Buffer, secret: Buffer, userId: string): SealedSecret {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(boundTo(userId));
  const ciphertext = Buffer.concat([cipher.update(secret), cipher.final(), cipher.getAuthTag()]);
  return { ciphertext, iv };
}

/** Throws when the key is wrong, the stored bytes were altered, or they belong to another account. */
export function openSecret(key: Buffer, { ciphertext, iv }: SealedSecret, userId: string): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(boundTo(userId));
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  return Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
}

export function newRecoveryCodes(): string[] {
  const codes = new Set<string>();
  while (codes.size < RECOVERY_CODE_COUNT) {
    let code = '';
    for (let i = 0; i < RECOVERY_CODE_LENGTH; i++) code += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
    codes.add(code);
  }
  return [...codes];
}

/** Upper case, without spaces or dashes; `null` when it cannot be a recovery code. */
export function normaliseRecoveryCode(typed: string): string | null {
  const code = typed.replace(/[\s-]/g, '').toUpperCase();
  return code.length === RECOVERY_CODE_LENGTH && [...code].every((char) => RECOVERY_ALPHABET.includes(char)) ? code : null;
}

/** HMAC-SHA-256 under a pepper derived from the key: what is stored, never the code. */
export function hashRecoveryCode(key: Buffer, code: string): string {
  const pepper = createHmac('sha256', key).update('binah-recovery-code-pepper').digest();
  return createHmac('sha256', pepper).update(code).digest('hex');
}
