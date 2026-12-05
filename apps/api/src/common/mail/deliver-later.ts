import type { Logger } from '@nestjs/common';
import { MailDeliveryError, type MailMessage, type MailSender } from './mail-sender.js';

/**
 * Sends `message` after a decision committed, without holding the admin's answer: tried twice,
 * then logged once as `failure` with `context` and the provider's code, never the address or the
 * link. Never rejects, so nothing is left unhandled; a failed email never undoes the decision.
 * The guichet's shop decisions (03-04) and change requests (03-07) do the same inline.
 */
export function deliverLater(mail: MailSender, logger: Logger, message: MailMessage, failure: string, context: Record<string, unknown>): void {
  void (async () => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await mail.send(message);
        return;
      } catch (error) {
        if (attempt < 2) continue;
        logger.error(failure, {
          ...context,
          errorCode: error instanceof MailDeliveryError ? error.code : 'MAIL_UNEXPECTED',
          ...(error instanceof MailDeliveryError && error.status !== undefined && { status: error.status }),
        });
      }
    }
  })();
}
