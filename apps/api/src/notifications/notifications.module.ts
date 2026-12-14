import { Module, type OnModuleInit } from '@nestjs/common';
import { WhatsAppMessagesModule } from '../common/phone-messages/phone-messages.module.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { VerifiedPhonesModule } from '../phone-verification/public/index.js';
import { NotificationSweep } from './notification-sweep.service.js';
import { NotificationsService } from './notifications.service.js';

/**
 * The WhatsApp outbox (story 11-01): `identity/public` (deletion hook), `phone-verification/public`
 * (the reader's verified number), `common/phone-messages` (the sender), prisma. It knows no domain
 * (epic 11's `## Boundaries`): domains call `notify` and register what their kind says.
 */
@Module({
  imports: [WhatsAppMessagesModule, VerifiedPhonesModule, AccountDeletionHooksModule],
  providers: [NotificationsService, NotificationSweep],
  exports: [NotificationsService],
})
export class NotificationsModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.notifications.forgetReader(tx, userId));
  }
}
