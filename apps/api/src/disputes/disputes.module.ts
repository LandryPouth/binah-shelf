import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { DisputePhotosModule } from '../listings/public/index.js';
import { NotificationsModule, NotificationsService } from '../notifications/public/index.js';
import { DisputeSweeps } from './dispute-sweeps.service.js';
import { DisputesController } from './disputes.controller.js';
import { DisputesService } from './disputes.service.js';
import { SellerDisputesController } from './seller-disputes.controller.js';

/**
 * Disputes (story 09-04): a reader's dispute on an order, the shop's answers, the escalation to the
 * owner. Uses `orders/public` (an order's parties, status, dates and lines), `shops/public` (the
 * caller's own shop), `listings/public` (the parties' photos), `identity/public`,
 * `notifications/public`, `audit/public`, prisma and common (`disputes-boundaries`); others use only
 * `disputes/public` (`disputes-public-only`). Owns `Dispute`, `DisputeMessage` and `DisputePhoto`
 * (`dispute-writes.spec.ts`). No money moves here: epic 08 reads the outcome.
 */
@Module({
  imports: [AuditModule, NotificationsModule, AccountDeletionHooksModule, DisputePhotosModule],
  controllers: [DisputesController, SellerDisputesController],
  providers: [DisputesService, DisputeSweeps],
})
export class DisputesModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly notifications: NotificationsService,
    private readonly disputes: DisputesService,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.disputes.forgetAccount(tx, userId));
    this.notifications.render('DISPUTE_OPENED', (disputeId, language) => this.disputes.openedMessage(disputeId, language));
    this.notifications.render('DISPUTE_ANSWERED', (disputeId, language) => this.disputes.answeredMessage(disputeId, language));
  }
}
