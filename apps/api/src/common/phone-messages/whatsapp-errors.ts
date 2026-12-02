import type { PhoneDeliveryCode } from './phone-code-sender.js';

/**
 * Meta's WhatsApp error codes, read 01/12/2026 (03-02) and 02/12/2026 (03-06) on
 * https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes. Meta gives
 * them « synchronously as a Graph API response, asynchronously via webhook, or both »: the
 * send answer (03-02) and the `failed` status of the webhook (03-06) read the same codes.
 */

/**
 * The send's synchronous refusals (03-02). Anything unlisted is PROVIDER_REFUSED: our
 * configuration or account, not the reader's number.
 */
export const SEND_REFUSALS: Readonly<Record<number, PhoneDeliveryCode>> = {
  131026: 'NOT_ON_WHATSAPP', // message undeliverable: not a WhatsApp user, terms not accepted…
  131030: 'INVALID_NUMBER', // recipient not in the test number's allowed list
  131021: 'INVALID_NUMBER', // recipient is the sender
  131000: 'PROVIDER_UNAVAILABLE', // unknown error, retry
  131016: 'PROVIDER_UNAVAILABLE', // service unavailable
  130429: 'PROVIDER_UNAVAILABLE', // throughput reached
  131056: 'PROVIDER_UNAVAILABLE', // too many messages to this recipient, wait
};

/** Why WhatsApp could not deliver an accepted code, as the code step shows it (03-06). */
export type DeliveryFailure = 'NOT_ON_WHATSAPP' | 'UNDELIVERABLE' | 'OTHER';

/**
 * A `failed` status's error code → the code step's state. Only 131026 means « this number has
 * no WhatsApp » (« Utiliser un autre numéro »); the recipient-side refusals below mean the
 * message will not reach that number now; anything else (our account, Meta down, no code) is OTHER.
 */
const DELIVERY_FAILURES: Readonly<Record<number, DeliveryFailure>> = {
  131026: 'NOT_ON_WHATSAPP', // not a WhatsApp phone number (or terms not accepted, outdated app)
  131049: 'UNDELIVERABLE', // not delivered « to maintain healthy ecosystem engagement »
  131050: 'UNDELIVERABLE', // the recipient stopped receiving such messages
  131047: 'UNDELIVERABLE', // outside the 24 h window
  131030: 'UNDELIVERABLE', // not in the test number's allowed list
  131021: 'UNDELIVERABLE', // recipient is the sender
  131056: 'UNDELIVERABLE', // too many messages to this recipient
};

/**
 * The delivery failures that free the account's hourly limit and the 60 s wait: the message was
 * not delivered, so not billed, and « Renvoyer » may help. NOT_ON_WHATSAPP stays counted, like
 * 03-02's synchronous refusal (décidé par l’humain le 02/12): a resend to that number cannot help.
 */
export const FREED_BY_DELIVERY_FAILURE: readonly DeliveryFailure[] = ['UNDELIVERABLE', 'OTHER'];

export function deliveryErrorFor(code: number | undefined): DeliveryFailure {
  return (code !== undefined && Object.hasOwn(DELIVERY_FAILURES, code) && DELIVERY_FAILURES[code]) || 'OTHER';
}
