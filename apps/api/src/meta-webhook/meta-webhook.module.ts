import { Module } from '@nestjs/common';
import { WHATSAPP_WEBHOOK_CONFIG, whatsAppWebhookConfig } from './config.js';
import { MetaWebhookDevPlayer } from './dev-player.js';
import { MetaWebhookHandlers } from './handlers.js';
import { MetaWebhookCleanup } from './meta-webhook-cleanup.service.js';
import { MetaWebhookController } from './meta-webhook.controller.js';
import { MetaWebhookPending, MetaWebhookService } from './meta-webhook.service.js';

/**
 * Meta's signed WhatsApp webhook (`/webhooks/whatsapp`, story 03-06), shared since story 11-02.
 * It knows no domain: `phone-verification` and `notifications` register their status owners and
 * inbound handlers through `meta-webhook/public`.
 */
@Module({
  controllers: [MetaWebhookController],
  providers: [
    MetaWebhookService,
    { provide: MetaWebhookPending, useExisting: MetaWebhookService },
    MetaWebhookHandlers,
    MetaWebhookDevPlayer,
    MetaWebhookCleanup,
    // Read once at startup: production with the Cloud API sender and no webhook secret refuses to start.
    { provide: WHATSAPP_WEBHOOK_CONFIG, useFactory: () => whatsAppWebhookConfig() },
  ],
  exports: [MetaWebhookHandlers, MetaWebhookPending, MetaWebhookDevPlayer],
})
export class MetaWebhookModule {}
