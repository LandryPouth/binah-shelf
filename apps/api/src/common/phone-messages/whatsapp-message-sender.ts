/** The message templates Binah sends readers (story 11-01), one Meta template per kind, in French and English. */
export const WHATSAPP_MESSAGE_TEMPLATES = ['request_answered', 'request_found', 'shelf_price_drop', 'shelf_back_in_stock', 'order_accepted', 'order_ready', 'order_handed_over', 'dispute_opened', 'dispute_answered', 'dispute_decided', 'payout_number_changing', 'payout_sent', 'payout_number_refused', 'refund_sent'] as const;
export type WhatsAppMessageTemplate = (typeof WHATSAPP_MESSAGE_TEMPLATES)[number];

/** The recipient's language: their account's (`User.locale`), French when unset. */
export type WhatsAppLanguage = 'fr' | 'en';

/** What the provider said when it accepted the message. */
export interface SentMessage {
  /** Meta's `wamid` (story 11-02 matches delivery statuses with it); null when none came back usable. */
  providerMessageId: string | null;
}

/**
 * Sends a template message to a reader's WhatsApp (story 11-01): every kind of message goes
 * through this one port, next to `PhoneCodeSender`. Meta Cloud API with its variables, the dev
 * sender without them in development and tests; `WhatsAppMessagesModule` picks it from the env.
 * Only `notifications` depends on it (dependency-cruiser): a message goes through the outbox only.
 */
export abstract class WhatsAppMessageSender {
  /** False when production has no message template configured: every send is skipped, never tried. */
  readonly configured: boolean = true;
  /** True only for the dev sender: nothing leaves the machine (the dev outbox page relies on it). */
  readonly simulated: boolean = false;

  /** Resolves once the provider accepted the message; rejects with `WhatsAppSendError`. */
  abstract send(phoneE164: string, template: WhatsAppMessageTemplate, language: WhatsAppLanguage, params: readonly string[]): Promise<SentMessage>;

  /**
   * A plain text answering the person's own message (story 11-02: the « STOP » / « START »
   * confirmation). Meta allows it within 24 h of their message, without a template.
   */
  abstract sendText(phoneE164: string, text: string, language: WhatsAppLanguage): Promise<SentMessage>;
}

/**
 * The provider refused the message or could not be reached. The message holds a constant and
 * Meta's numeric code only: never the number, the template's parameters or Meta's text.
 */
export class WhatsAppSendError extends Error {
  override readonly name = 'WhatsAppSendError';
  constructor(
    readonly reason: 'PROVIDER_UNAVAILABLE' | 'PROVIDER_REFUSED' | 'PROVIDER_TIMEOUT',
    readonly providerCode?: number,
  ) {
    super(`WhatsApp message failed: ${reason}${providerCode === undefined ? '' : ` (${providerCode})`}`);
  }
}

/**
 * Production without the message templates (epic 11, owner decision 3): the API starts, every
 * notification is recorded `SKIPPED · NOT_CONFIGURED`, and the start logs one warning.
 */
export class NotConfiguredWhatsAppMessageSender extends WhatsAppMessageSender {
  override readonly configured = false;

  send(): Promise<SentMessage> {
    return Promise.reject(new Error('WhatsApp messages are not configured'));
  }

  sendText(): Promise<SentMessage> {
    return Promise.reject(new Error('WhatsApp messages are not configured'));
  }
}
