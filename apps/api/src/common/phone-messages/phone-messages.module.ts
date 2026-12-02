import { Module } from '@nestjs/common';
import { isDevelopmentLike } from '../mail/dev-mail-sender.js';
import { DevPhoneCodeSender } from './dev-phone-code-sender.js';
import { PhoneCodeSender } from './phone-code-sender.js';
import { WhatsAppCloudCodeSender } from './whatsapp-cloud-code-sender.js';

const WHATSAPP_VARIABLES = ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_TEMPLATE_NAME'] as const;

/** Whether the Cloud API sender is the one in use: its three variables are set. */
export function cloudApiConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return WHATSAPP_VARIABLES.every((name) => Boolean(env[name]?.trim()));
}

/**
 * WhatsApp Cloud API when its three variables are set; the dev sender otherwise, in
 * development and tests only. Production without them refuses to start (a code that silently
 * goes nowhere blocks every application), and so does a half configuration anywhere: it is a
 * typo, not a choice. Error messages name variables, never values.
 */
export function createPhoneCodeSender(env: NodeJS.ProcessEnv = process.env): PhoneCodeSender {
  const values = WHATSAPP_VARIABLES.map((name) => env[name]?.trim() ?? '');
  const missing = WHATSAPP_VARIABLES.filter((_, i) => !values[i]);
  if (missing.length === 0) {
    const [accessToken, phoneNumberId, templateName] = values as [string, string, string];
    return new WhatsAppCloudCodeSender({ accessToken, phoneNumberId, templateName });
  }
  if (missing.length < WHATSAPP_VARIABLES.length)
    throw new Error(`WhatsApp is half configured: ${missing.join(', ')} missing in the API environment`);
  if (!isDevelopmentLike(env))
    throw new Error(
      `${WHATSAPP_VARIABLES.join(', ')} are missing: set them in the API environment (shop phone codes need them outside development)`,
    );
  return new DevPhoneCodeSender(env);
}

/** The code-sending adapter, imported by `PhoneVerificationModule` only. */
@Module({
  providers: [{ provide: PhoneCodeSender, useFactory: () => createPhoneCodeSender() }],
  exports: [PhoneCodeSender],
})
export class PhoneMessagesModule {}
