import type { Logger } from '@nestjs/common';
import { MailDeliveryError, type MailMessage, type MailSender } from './mail-sender.js';

/**
 * How long a failed email waits before its second try (review 04-05, P3-15): a provider's
 * passing error has time to clear. The e2e tests set it to 0 so they need not wait.
 */
export const mailRetry = { delayMs: 30_000 };

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Sends the email `compose` builds after a decision committed, without holding the admin's
 * answer: tried twice, `mailRetry.delayMs` apart, then logged once as `failure` with `context`
 * and the provider's code, never the address or the link. A template that throws is logged the
 * same way (`MAIL_UNEXPECTED`). Never throws nor rejects, so nothing is left unhandled; a failed
 * email never undoes the decision. The guichet's shop decisions (03-04) and book references
 * (04-05) send through it.
 */
export function deliverLater(mail: MailSender, logger: Logger, compose: () => MailMessage, failure: string, context: Record<string, unknown>): void {
  void deliver(mail, logger, compose, failure, context);
}

/** `deliverLater`, for a caller that keeps what was told (08-09): resolves to whether the email left. Never rejects. */
export async function deliver(mail: MailSender, logger: Logger, compose: () => MailMessage, failure: string, context: Record<string, unknown>): Promise<boolean> {
  let message: MailMessage;
  try {
    message = compose();
  } catch {
    logger.error(failure, { ...context, errorCode: 'MAIL_UNEXPECTED' });
    return false;
  }
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await mail.send(message);
      return true;
    } catch (error) {
      if (attempt < 2) {
        await pause(mailRetry.delayMs);
        continue;
      }
      logger.error(failure, {
        ...context,
        errorCode: error instanceof MailDeliveryError ? error.code : 'MAIL_UNEXPECTED',
        ...(error instanceof MailDeliveryError && error.status !== undefined && { status: error.status }),
      });
    }
  }
  return false;
}
