import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { PhoneMessagesModule } from '../common/phone-messages/phone-messages.module.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { PhoneVerificationCleanup } from './phone-verification-cleanup.service.js';
import { PhoneVerificationController } from './phone-verification.controller.js';
import { PhoneVerificationService } from './phone-verification.service.js';
import { PhoneVerifications } from './phone-verifications.js';
import { WHATSAPP_WEBHOOK_CONFIG, whatsAppWebhookConfig } from './whatsapp-webhook/config.js';
import { WhatsAppWebhookController } from './whatsapp-webhook/whatsapp-webhook.controller.js';
import { WhatsAppWebhookService } from './whatsapp-webhook/whatsapp-webhook.service.js';

/**
 * The account's phone verification by a WhatsApp code (story 03-02), and Meta's signed
 * webhook that says whether the code arrived (story 03-06). Other modules use
 * `PhoneVerifications` (phone-verification/public) only; the sender stays inside.
 */
@Module({
  imports: [AuditModule, PhoneMessagesModule, AccountDeletionHooksModule],
  controllers: [PhoneVerificationController, WhatsAppWebhookController],
  providers: [
    PhoneVerificationService,
    PhoneVerifications,
    PhoneVerificationCleanup,
    WhatsAppWebhookService,
    // Read once at startup: production with the Cloud API sender and no webhook secret refuses to start.
    { provide: WHATSAPP_WEBHOOK_CONFIG, useFactory: () => whatsAppWebhookConfig() },
  ],
  exports: [PhoneVerifications],
})
export class PhoneVerificationModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly verifications: PhoneVerificationService,
  ) {}

  /** A deleted account is anonymised, never removed (02-06): its numbers go with the deletion. */
  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.verifications.forgetAccount(tx, userId));
  }
}
