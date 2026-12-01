import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { PhoneMessagesModule } from '../common/phone-messages/phone-messages.module.js';
import { PhoneVerificationController } from './phone-verification.controller.js';
import { PhoneVerificationService } from './phone-verification.service.js';
import { PhoneVerifications } from './phone-verifications.js';

/**
 * The account's phone verification by a WhatsApp code (story 03-02). Other modules use
 * `PhoneVerifications` (phone-verification/public) only; the sender stays inside.
 */
@Module({
  imports: [AuditModule, PhoneMessagesModule],
  controllers: [PhoneVerificationController],
  providers: [PhoneVerificationService, PhoneVerifications],
  exports: [PhoneVerifications],
})
export class PhoneVerificationModule {}
