import { Module } from '@nestjs/common';
import { WHATSAPP_WEBHOOK_CONFIG, whatsAppWebhookConfig } from './config.js';
import { MetaWebhookDevPlayer } from './dev-player.js';
import { MetaWebhookHandlers } from './handlers.js';
import { MetaWebhookController } from './meta-webhook.controller.js';
import { MetaWebhookService } from './meta-webhook.service.js';

/**
 * Meta's signed WhatsApp webhook (`/webhooks/whatsapp`, story 03-06), shared since story 11-02.
 * It knows no domain: `phone-verification` and `notifications` register their status owners and
 * inbound handlers through `meta-webhook/public`.
 */
@Module({
  controllers: [MetaWebhookController],
  providers: [
    MetaWebhookService,
    MetaWebhookHandlers,
    MetaWebhookDevPlayer,
    // Read once at startup: production with the Cloud API sender and no webhook secret refuses to start.
    { provide: WHATSAPP_WEBHOOK_CONFIG, useFactory: () => whatsAppWebhookConfig() },
  ],
  exports: [MetaWebhookHandlers, MetaWebhookService, MetaWebhookDevPlayer],
})
export class MetaWebhookModule {}
