import { isDevelopmentLike } from '../../common/mail/dev-mail-sender.js';
import { cloudApiConfigured } from '../../common/phone-messages/phone-messages.module.js';

/** What the WhatsApp webhook needs; `null` when it is off (its routes answer 404). */
export interface WhatsAppWebhookConfig {
  /** Meta's app secret: the key of `X-Hub-Signature-256`. */
  appSecret: string;
  /** The token of Meta's verify handshake; null in development without one (the handshake answers 403). */
  verifyToken: string | null;
  /** Only statuses for this phone number id are read. */
  phoneNumberId: string;
}

export const WHATSAPP_WEBHOOK_CONFIG = Symbol('WHATSAPP_WEBHOOK_CONFIG');

/** The phone number id the dev transport stands for (fixtures and the `whatsapp:event` script). */
export const DEV_PHONE_NUMBER_ID = '100000000000000';

const WEBHOOK_VARIABLES = ['WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'] as const;

/**
 * Read once at startup. With the Cloud API sender, the webhook needs `WHATSAPP_APP_SECRET` and
 * `WHATSAPP_VERIFY_TOKEN`: production without them refuses to start, naming them (never a value);
 * development without them leaves the webhook off. With the dev sender (development and tests
 * only: production without the Cloud API already refuses to start), the webhook is on only when
 * `WHATSAPP_APP_SECRET` is set, for the `whatsapp:event` script, under the dev phone number id.
 */
export function whatsAppWebhookConfig(env: NodeJS.ProcessEnv = process.env): WhatsAppWebhookConfig | null {
  const appSecret = env.WHATSAPP_APP_SECRET?.trim() ?? '';
  const verifyToken = env.WHATSAPP_VERIFY_TOKEN?.trim() ?? '';
  if (cloudApiConfigured(env)) {
    const missing = WEBHOOK_VARIABLES.filter((name) => !env[name]?.trim());
    if (missing.length > 0) {
      if (isDevelopmentLike(env)) return null;
      throw new Error(
        `${missing.join(', ')} missing: set them in the API environment (the WhatsApp webhook needs them with the Cloud API sender)`,
      );
    }
    return { appSecret, verifyToken, phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID!.trim() };
  }
  if (!appSecret || !isDevelopmentLike(env)) return null;
  return { appSecret, verifyToken: verifyToken || null, phoneNumberId: DEV_PHONE_NUMBER_ID };
}
