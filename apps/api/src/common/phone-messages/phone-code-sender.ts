/**
 * Stable reasons a code was not delivered: safe to log and to map to an API answer.
 * `PROVIDER_TIMEOUT`: no answer in time, so the message may still have been delivered.
 */
export type PhoneDeliveryCode =
  | 'NOT_ON_WHATSAPP'
  | 'INVALID_NUMBER'
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_REFUSED'
  | 'PROVIDER_TIMEOUT';

/** What the provider said when it accepted the message. */
export interface SentCode {
  /** Meta's `wamid` (story 03-06 matches delivery events with it); null when none came back usable. */
  providerMessageId: string | null;
}

/**
 * Sends a verification code to a phone (story 03-02): WhatsApp Cloud API today, SMS later as
 * one more class. Only `phone-verification` depends on it (dependency-cruiser): a code is sent
 * through the verification flow only. `PhoneMessagesModule` picks the implementation from the env.
 */
export abstract class PhoneCodeSender {
  /** Resolves once the provider accepted the message; rejects with `PhoneDeliveryError`. */
  abstract sendCode(phoneE164: string, code: string, locale: 'fr'): Promise<SentCode>;
}

/**
 * The provider refused or could not be reached. `code` is a constant; `providerCode` is the
 * provider's numeric error code when it gave one. The message never holds the number or the code.
 */
export class PhoneDeliveryError extends Error {
  override readonly name = 'PhoneDeliveryError';
  constructor(
    readonly code: PhoneDeliveryCode,
    readonly providerCode?: number,
  ) {
    super(`Phone code delivery failed: ${code}`);
  }
}
