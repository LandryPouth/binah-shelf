import { Module, type OnModuleInit } from '@nestjs/common';
import { WhatsAppMessagesModule } from '../common/phone-messages/phone-messages.module.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { MetaWebhookHandlers, MetaWebhookModule } from '../meta-webhook/public/index.js';
import { PhoneVerifiedHooks, PhoneVerifiedHooksModule, VerifiedPhonesModule } from '../phone-verification/public/index.js';
import { DevWhatsAppController } from './dev-whatsapp.controller.js';
import { DEV_MESSAGE_ID_PREFIX, NotificationWebhook } from './notification-webhook.js';
import { NotificationSweep } from './notification-sweep.service.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationPreferencesController } from './preferences.controller.js';
import { NotificationPreferences } from './preferences.service.js';

/**
 * The WhatsApp outbox (story 11-01): `identity/public` (deletion hook), `phone-verification/public`
 * (the reader's verified number; « Ce qu'on vous envoie », story 11-03), `common/phone-messages` (the sender), `meta-webhook/public` (its
 * messages' statuses and the « STOP » opt-out, story 11-02, plus the dev outbox page), prisma. It knows no domain
 * (epic 11's `## Boundaries`): domains call `notify` and register what their kind says.
 */
@Module({
  imports: [WhatsAppMessagesModule, VerifiedPhonesModule, PhoneVerifiedHooksModule, AccountDeletionHooksModule, MetaWebhookModule],
  controllers: [DevWhatsAppController, NotificationPreferencesController],
  providers: [NotificationsService, NotificationSweep, NotificationWebhook, NotificationPreferences],
  exports: [NotificationsService],
})
export class NotificationsModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly notifications: NotificationsService,
    private readonly webhook: MetaWebhookHandlers,
    private readonly fromMeta: NotificationWebhook,
    private readonly verifiedHooks: PhoneVerifiedHooks,
    private readonly preferences: NotificationPreferences,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.notifications.forgetReader(tx, userId));
    // A number verified: yes for another number, or another account's yes for this one, stops standing.
    this.verifiedHooks.register((tx, userId, phone) => this.preferences.supersede(tx, userId, phone));
    this.webhook.onStatus('notifications', this.fromMeta.statusOwner, { devIdPrefix: DEV_MESSAGE_ID_PREFIX });
    this.webhook.onInbound(this.fromMeta.onInbound);
  }
}
