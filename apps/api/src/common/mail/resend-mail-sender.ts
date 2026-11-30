import { MailDeliveryError, type MailMessage, MailSender } from './mail-sender.js';

const RESEND_EMAILS_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10_000;

/**
 * Sends through Resend's REST API (`POST /emails`), with `fetch`: one call does not
 * justify the SDK. A refusal becomes a `MailDeliveryError` whose code is Resend's error
 * name in capitals (`RESEND_VALIDATION_ERROR`), never its message (which may quote the
 * address).
 */
export class ResendMailSender extends MailSender {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly send_: typeof fetch = fetch,
  ) {
    super();
  }

  async send({ to, subject, text, html }: MailMessage): Promise<void> {
    let res: Response;
    try {
      res = await this.send_(RESEND_EMAILS_URL, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ from: this.from, to: [to], subject, text, html }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new MailDeliveryError('MAIL_UNREACHABLE');
    }
    if (res.ok) return;
    const body = (await res.json().catch(() => ({}))) as { name?: unknown };
    throw new MailDeliveryError(resendCode(body.name), res.status);
  }
}

/** `validation_error` → `RESEND_VALIDATION_ERROR`; anything unexpected → `RESEND_ERROR`. */
function resendCode(name: unknown): string {
  return typeof name === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(name)
    ? `RESEND_${name.toUpperCase()}`
    : 'RESEND_ERROR';
}
