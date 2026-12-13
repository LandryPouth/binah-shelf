import { Logger, Module } from '@nestjs/common';
import { isDevelopmentLike } from '../mail/dev-mail-sender.js';
import { DevPhoneCodeSender } from './dev-phone-code-sender.js';
import { DevWhatsAppMessageSender } from './dev-whatsapp-message-sender.js';
import { WHATSAPP_CONNECTION_VARIABLES, WHATSAPP_MESSAGE_TEMPLATE_VARIABLES, WHATSAPP_VARIABLES } from './meta-constants.js';
import { PhoneCodeSender } from './phone-code-sender.js';
import { WhatsAppCloudCodeSender } from './whatsapp-cloud-code-sender.js';
import { WhatsAppCloudMessageSender } from './whatsapp-cloud-message-sender.js';
import { NotConfiguredWhatsAppMessageSender, type WhatsAppMessageTemplate, WhatsAppMessageSender } from './whatsapp-message-sender.js';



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

const set = (env: NodeJS.ProcessEnv, name: string) => Boolean(env[name]?.trim());

/**
 * The message sender (story 11-01), chosen like `createPhoneCodeSender`: the Cloud API when its
 * connection and every message template are set; the dev sender when no template is set, in
 * development and tests only. Production without the templates starts (owner decision 3 of epic
 * 11): every notification is recorded `SKIPPED · NOT_CONFIGURED`, after one warning here. Half a
 * configuration (some templates, or templates without the connection) refuses to start anywhere:
 * it is a typo, not a choice. Messages name variables, never values.
 */
export function createWhatsAppMessageSender(
  env: NodeJS.ProcessEnv = process.env,
  warn: (message: string) => void = (message) => new Logger('WhatsAppMessages').warn(message),
): WhatsAppMessageSender {
  const templates = Object.entries(WHATSAPP_MESSAGE_TEMPLATE_VARIABLES) as [WhatsAppMessageTemplate, string][];
  const missingTemplates = templates.filter(([, name]) => !set(env, name)).map(([, name]) => name);
  if (missingTemplates.length === templates.length) {
    if (isDevelopmentLike(env)) return new DevWhatsAppMessageSender(env);
    warn(`WhatsApp messages are off: ${missingTemplates.join(', ')} not set, every notification is recorded SKIPPED · NOT_CONFIGURED`);
    return new NotConfiguredWhatsAppMessageSender();
  }
  const missing = [...WHATSAPP_CONNECTION_VARIABLES.filter((name) => !set(env, name)), ...missingTemplates];
  if (missing.length > 0) throw new Error(`WhatsApp messages are half configured: ${missing.join(', ')} missing in the API environment`);
  return new WhatsAppCloudMessageSender({
    accessToken: env.WHATSAPP_ACCESS_TOKEN!.trim(),
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID!.trim(),
    templates: Object.fromEntries(templates.map(([template, name]) => [template, env[name]!.trim()])) as Record<WhatsAppMessageTemplate, string>,
  });
}

/** The message-sending adapter (story 11-01), imported by `NotificationsModule` only. */
@Module({
  providers: [{ provide: WhatsAppMessageSender, useFactory: () => createWhatsAppMessageSender() }],
  exports: [WhatsAppMessageSender],
})
export class WhatsAppMessagesModule {}
