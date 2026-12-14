import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { isDevelopmentLike } from '../common/mail/dev-mail-sender.js';
import { randomUUID } from 'node:crypto';
import { cloudApiConfigured } from '../common/phone-messages/meta-constants.js';
import { DEV_PHONE_NUMBER_ID, WHATSAPP_WEBHOOK_CONFIG, type WhatsAppWebhookConfig } from './config.js';
import { MetaWebhookService, type WebhookTally } from './meta-webhook.service.js';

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
 * Plays a dev event as Meta would send it (story 11-02): the same body, read by the same schema
 * and rules as the signed webhook's, under the webhook's phone number id (the dev one when the
 * webhook is off). Development and tests with the dev senders only, so a reply never reaches Meta:
 * anywhere else it does not exist (404).
 */
@Injectable()
export class MetaWebhookDevPlayer {
  constructor(
    @Inject(WHATSAPP_WEBHOOK_CONFIG) private readonly config: WhatsAppWebhookConfig | null,
    private readonly webhook: MetaWebhookService,
  ) {}

  available(env: NodeJS.ProcessEnv = process.env): boolean {
    return isDevelopmentLike(env) && !cloudApiConfigured(env);
  }

  async play(event: DevEvent, now = new Date()): Promise<WebhookTally> {
    if (!this.available()) throw new NotFoundException();
    const phoneNumberId = this.config?.phoneNumberId ?? DEV_PHONE_NUMBER_ID;
    const inboundId = `wamid.dev-in-${randomUUID()}`;
    const body = devEventBody(event, phoneNumberId, Math.floor(now.getTime() / 1000), inboundId);
    return this.webhook.receive(JSON.parse(body), phoneNumberId, now);
  }
}
