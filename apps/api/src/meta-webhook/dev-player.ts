import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { isDevelopmentLike } from '../common/mail/dev-mail-sender.js';
import { WHATSAPP_WEBHOOK_CONFIG, type WhatsAppWebhookConfig } from './config.js';
import { MetaWebhookService, type WebhookTally } from './meta-webhook.service.js';
import { signMetaBody, verifyMetaSignature } from './signature.js';

/** The events the dev page and the `whatsapp:event` script play, as Meta would send them. */
export type DevEvent = { kind: 'delivered' | 'read' | 'failed'; wamid: string } | { kind: 'inbound'; fromE164: string; text: string };

/** Meta's body for one dev event, under `phoneNumberId`, at `timestamp` (Unix seconds). */
export function devEventBody(event: DevEvent, phoneNumberId: string, timestamp: number, inboundId: string): string {
  const value: Record<string, unknown> = { messaging_product: 'whatsapp', metadata: { display_phone_number: '237600000001', phone_number_id: phoneNumberId } };
  if (event.kind === 'inbound')
    value.messages = [{ from: event.fromE164.replace(/^\+/, ''), id: inboundId, timestamp: String(timestamp), type: 'text', text: { body: event.text } }];
  else
    value.statuses = [
      {
        id: event.wamid,
        status: event.kind,
        timestamp: String(timestamp),
        recipient_id: '237600000021',
        ...(event.kind === 'failed' ? { errors: [{ code: 131026, title: 'Message undeliverable' }] } : {}),
      },
    ];
  return JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'WABA', changes: [{ field: 'messages', value }] }] });
}

/**
 * Plays a dev event through the real webhook path (story 11-02): the body is signed with the
 * dev app secret, checked like Meta's, then received. Development and tests only, with the
 * webhook on: anywhere else it does not exist (404).
 */
@Injectable()
export class MetaWebhookDevPlayer {
  constructor(
    @Inject(WHATSAPP_WEBHOOK_CONFIG) private readonly config: WhatsAppWebhookConfig | null,
    private readonly webhook: MetaWebhookService,
  ) {}

  available(env: NodeJS.ProcessEnv = process.env): boolean {
    return this.config !== null && isDevelopmentLike(env);
  }

  async play(event: DevEvent, now = new Date()): Promise<WebhookTally> {
    if (!this.config || !this.available()) throw new NotFoundException();
    const inboundId = `wamid.dev-in-${now.getTime()}-${Math.random().toString(36).slice(2, 10)}`;
    const body = devEventBody(event, this.config.phoneNumberId, Math.floor(now.getTime() / 1000), inboundId);
    const raw = Buffer.from(body, 'utf8');
    if (!verifyMetaSignature(raw, signMetaBody(body, this.config.appSecret), this.config.appSecret)) throw new NotFoundException();
    return this.webhook.receive(JSON.parse(body), this.config.phoneNumberId, now);
  }
}
