import { randomUUID } from 'node:crypto';
import { isDevelopmentLike } from '../mail/dev-mail-sender.js';
import type { DevPhoneSink } from './dev-phone-code-sender.js';
import { devOutbox } from './dev-outbox.js';
import { maskPhone } from './phone-mask.js';
import { type SentMessage, type WhatsAppLanguage, WhatsAppMessageSender, type WhatsAppMessageTemplate } from './whatsapp-message-sender.js';

const toStdout: DevPhoneSink = (line) => {
  process.stdout.write(line);
};

/**
 * Development and tests without Meta (story 11-01): nothing is sent; the masked number, the
 * template, its language and its parameters go to the API terminal
 * (`[whatsapp] +237 6•• •• •• 12 · request_answered · fr · Page 237 · 5 500 F · …`), beside the
 * logger like `DevPhoneCodeSender`, and a fake `wamid.dev-…` id comes back. Refused in production
 * (and with no `NODE_ENV`, which counts as production).
 */
export class DevWhatsAppMessageSender extends WhatsAppMessageSender {
  override readonly simulated = true;

  constructor(
    env: NodeJS.ProcessEnv = process.env,
    private readonly sink: DevPhoneSink = toStdout,
  ) {
    super();
    if (!isDevelopmentLike(env))
      throw new Error('DevWhatsAppMessageSender is for development only: set the WhatsApp message variables in production');
  }

  send(phoneE164: string, template: WhatsAppMessageTemplate, language: WhatsAppLanguage, params: readonly string[]): Promise<SentMessage> {
    const providerMessageId = `wamid.dev-msg-${randomUUID()}`;
    this.sink(`[whatsapp] ${[maskPhone(phoneE164), template, language, ...params].join(' · ')}\n`);
    devOutbox.record({ wamid: providerMessageId, phoneE164, template, language, params });
    return Promise.resolve({ providerMessageId });
  }

  sendText(phoneE164: string, text: string, language: WhatsAppLanguage): Promise<SentMessage> {
    const providerMessageId = `wamid.dev-msg-${randomUUID()}`;
    this.sink(`[whatsapp] ${maskPhone(phoneE164)} · text · ${language} · ${text}\n`);
    devOutbox.record({ wamid: providerMessageId, phoneE164, template: 'text', language, params: [text] });
    return Promise.resolve({ providerMessageId });
  }
}
