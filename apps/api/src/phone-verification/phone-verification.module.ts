import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { PhoneMessagesModule } from '../common/phone-messages/phone-messages.module.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { PhoneVerificationCleanup } from './phone-verification-cleanup.service.js';
import { PhoneVerificationController } from './phone-verification.controller.js';
import { PhoneVerificationService } from './phone-verification.service.js';
import { PhoneVerifications } from './phone-verifications.js';
import { PurposeCodes } from './purpose-codes.js';
import { MetaWebhookHandlers, MetaWebhookModule } from '../meta-webhook/public/index.js';
import { codeStatusOwner, DEV_CODE_ID_PREFIX } from './code-status-owner.js';
import { PhoneVerifiedHooksModule } from './phone-verified-hooks.js';

/**
 * The account's phone verification by a WhatsApp code (story 03-02). Whether the code arrived
 * (story 03-06) comes from the shared webhook (`meta-webhook`, story 11-02), where this module
 * registers the owner of its codes' message ids. Other modules use
 * `PhoneVerifications` (phone-verification/public) only; the sender stays inside.
 */
@Module({
  imports: [AuditModule, PhoneMessagesModule, AccountDeletionHooksModule, MetaWebhookModule, PhoneVerifiedHooksModule],
  controllers: [PhoneVerificationController],
  providers: [
    PhoneVerificationService,
    PhoneVerifications,
    PhoneVerificationCleanup,
    PurposeCodes,
  ],
  exports: [PhoneVerifications, PurposeCodes],
})
export class PhoneVerificationModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly verifications: PhoneVerificationService,
    private readonly webhook: MetaWebhookHandlers,
  ) {}

  /** A deleted account is anonymised, never removed (02-06): its numbers go with the deletion. */
  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.verifications.forgetAccount(tx, userId));
    this.webhook.onStatus('phone-verification', codeStatusOwner, { devIdPrefix: DEV_CODE_ID_PREFIX });
  }
}
