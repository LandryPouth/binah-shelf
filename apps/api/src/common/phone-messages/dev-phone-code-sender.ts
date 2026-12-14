import { randomUUID } from 'node:crypto';
import { isDevelopmentLike } from '../mail/dev-mail-sender.js';
import { PhoneCodeSender, PhoneDeliveryError, type SentCode } from './phone-code-sender.js';
import { devOutbox } from './dev-outbox.js';
import { maskPhone } from './phone-mask.js';

export type DevPhoneSink = (line: string) => void;

const toStdout: DevPhoneSink = (line) => {
  process.stdout.write(line);
};

/**
 * Development without the WhatsApp variables: nothing is sent, the masked number and the
 * code are written to the API terminal (`[code] +237 6•• •• •• 21 → 471905`), beside the
 * logger, not through it (like `DevMailSender`), then the fake message id the `whatsapp:event`
 * script posts delivery events for (story 03-06). Refused in production (and with no
 * `NODE_ENV`, which counts as production).
 *
 * To play the code step's failure states without Meta, two number endings answer as Meta
 * would: `…0000` has no WhatsApp, `…9999` finds the provider down.
 */
export class DevPhoneCodeSender extends PhoneCodeSender {
  constructor(
    env: NodeJS.ProcessEnv = process.env,
    private readonly sink: DevPhoneSink = toStdout,
  ) {
    super();
    if (!isDevelopmentLike(env))
      throw new Error(
        'DevPhoneCodeSender is for development only: set WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_TEMPLATE_NAME in production',
      );
  }

  sendCode(phoneE164: string, code: string, _locale?: 'fr'): Promise<SentCode> {
    if (phoneE164.endsWith('0000')) return Promise.reject(new PhoneDeliveryError('NOT_ON_WHATSAPP'));
    if (phoneE164.endsWith('9999')) return Promise.reject(new PhoneDeliveryError('PROVIDER_UNAVAILABLE'));
    const providerMessageId = `wamid.dev-code-${randomUUID()}`;
    this.sink(`[code] ${maskPhone(phoneE164)} → ${code}\n`);
    devOutbox.record({ wamid: providerMessageId, phoneE164, template: 'code', language: 'fr', params: [code] });
    // The fake message id, for the webhook's dev script (story 03-06).
    this.sink(`[wamid] ${providerMessageId} · pnpm --filter api run whatsapp:event -- delivered --wamid ${providerMessageId}\n`);
    return Promise.resolve({ providerMessageId });
  }
}
