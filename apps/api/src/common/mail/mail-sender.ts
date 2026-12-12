/** One email: plain text, a simple HTML version, the link it carries and the language it is written in. */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** The one link of the email (its button), written to the dev log by `DevMailSender`. */
  link: string;
  /** The recipient's language (story 12-02), printed by `DevMailSender`. */
  locale: 'fr' | 'en';
}

/**
 * Sends account emails (epic 02) and, later, notifications (epic 11). Modules depend on
 * this class, never on Resend: `MailModule` picks the implementation from the env.
 */
export abstract class MailSender {
  /** Resolves once the provider accepted the email; rejects with `MailDeliveryError`. */
  abstract send(message: MailMessage): Promise<void>;
}

/**
 * The provider refused or could not be reached. `code` is a constant (`RESEND_…`,
 * `MAIL_UNREACHABLE`), safe to log; the message never holds the address or the link.
 */
export class MailDeliveryError extends Error {
  override readonly name = 'MailDeliveryError';
  constructor(
    readonly code: string,
    readonly status?: number,
  ) {
    super(`Mail delivery failed: ${code}`);
  }
}
