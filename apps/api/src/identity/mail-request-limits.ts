import { createHash } from 'node:crypto';
import { LoginFailures } from './login-failures.js';

/** At most 3 emails asked in 15 minutes per address and per client IP (story 02-04). */
export const MAIL_REQUEST_LIMIT = 3;
export const MAIL_REQUEST_WINDOW_MS = 15 * 60_000;

const key = (kind: string, value: string) => createHash('sha256').update(`${kind}\n${value}`).digest('base64url');

/**
 * Counts « send me a link » requests (forgot password, resend the confirmation), per
 * email and per client IP. Every request counts, whether the account exists or not, so
 * the 429 tells nothing about it. Keys are hashed: no address is kept in memory in clear.
 * In memory, like the login limiter: one API instance.
 */
export class MailRequestLimits {
  private readonly byEmail = new LoginFailures(MAIL_REQUEST_LIMIT, MAIL_REQUEST_WINDOW_MS);
  private readonly byIp = new LoginFailures(MAIL_REQUEST_LIMIT, MAIL_REQUEST_WINDOW_MS);

  /** Counts this request; false when either limit is already reached. */
  allow(email: string, ip: string, now = Date.now()): boolean {
    const forEmail = this.byEmail.begin(key('email', email), now);
    if (!forEmail) return false;
    if (!this.byIp.begin(key('ip', ip), now)) {
      // Refused for its address: it does not use up the email's allowance.
      this.byEmail.forgive(forEmail, now);
      return false;
    }
    return true;
  }
}
