import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule, IdentityProofModule } from '../identity/public/index.js';
import { LedgerModule } from '../ledger/public/index.js';
import { NotificationsModule } from '../notifications/public/index.js';
import { OrderCancelGuards, OrdersModule } from '../orders/public/index.js';
import { DisbursementBook } from './disbursements/disbursement-book.js';
import { DisbursementHooks } from './disbursements/disbursement-hooks.js';
import { DisbursementJob } from './disbursements/disbursement-job.service.js';
import { Disbursements } from './disbursements/disbursements.service.js';
import { MONEY_OUT_CONFIG, moneyOutConfig } from './disbursements/money-out.config.js';
import { PhoneVerificationModule } from '../phone-verification/public/index.js';
import { EscrowController } from './escrow.controller.js';
import { EscrowRelease } from './escrow-release.service.js';
import { EscrowViews } from './escrow-view.service.js';
import { forgetPayoutNumbers, lockPayoutNumbers } from './forget-payout-numbers.js';
import { LateOrdersModule } from './late-orders.module.js';
import { OperationBook } from './operation-book.js';
import { OwnerPayoutNumbers } from './owner-payout-numbers.service.js';
import { PayingNumberLimit } from './paying-number-limit.js';
import { forgetPayer } from './payer-number.js';
import { PaymentPoller } from './payment-poller.service.js';
import { PaymentSettlement } from './payment-settlement.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PayoutCancelLimit } from './payout-cancel-limit.js';
import { PayoutHolderChecks } from './payout-holder-checks.service.js';
import { PayoutNumberNotices } from './payout-number-notices.js';
import { PayoutNumberOwnerModule } from './payout-number-owner.module.js';
import { SellerEscrowController } from './seller-escrow.controller.js';
import { SellerPayoutNumberController } from './payout-numbers.controller.js';
import { PayoutNumbers } from './payout-numbers.service.js';
import { SellerPayoutsController } from './payouts/next-payout.controller.js';
import { NextPayout } from './payouts/next-payout.service.js';
import { PAYOUT_BATCH_CONFIG, payoutBatchConfig } from './payouts/payout-batch.config.js';
import { PayoutBatch } from './payouts/payout-batch.service.js';
import { PayoutHook } from './payouts/payout-hook.js';
import { PayoutNotices } from './payouts/payout-notices.js';
import { createHolderNames, HOLDER_NAMES } from './provider/holder-names.js';
import { PaymentProviderModule } from './provider/payment-provider.module.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './provider/payment-provider.js';
import { ReconciliationModule } from './reconciliation.module.js';
import { OrderRefundsController } from './refunds/order-refunds.controller.js';
import { RefundHook } from './refunds/refund-hook.js';
import { RefundNotices } from './refunds/refund-notices.js';
import { RefundSweeps } from './refunds/refund-sweeps.service.js';
import { RefundViewsModule } from './refunds/refund-views.module.js';
import { Refunds } from './refunds/refunds.service.js';
import { SellerOrderRefundsController } from './refunds/seller-order-refunds.controller.js';

/**
 * Payments (epic 08): a reader's Mobile Money payment of an order, asked by « Payer » and confirmed
 * by the polling job alone. Owns the provider adapter (`provider/`), `PaymentIntent` and
 * `ProviderOperation` (`payments-writes.spec.ts`), and `OrderEscrow`; the money of each success is
 * booked through `ledger/public` (story 08-04). Uses `orders/public`, `audit/public`,
 * `identity/public`, prisma and common (`payments-boundaries`); others use only `payments/public`.
 * The provider is read once at start: a wrong or missing variable stops the API, naming it.
 * It registers what a deleted account keeps (`forgetPayer`), and that an order whose payment is under
 * way, unknown or received is not cancelled by its reader (`OrderCancelGuards`).
 * The money going out (story 08-14, `disbursements/`): payouts and refunds leave through
 * `DisbursementJob` alone; 08-06 and 08-07 register their `DisbursementHooks` here. `MONEY_OUT` is
 * read once at start, as the provider is. The shops' 10:00 payouts (story 08-06, `payouts/`) queue
 * through those doors and are the hook of kind `SHOP`.
 *
 * It owns the shops' payout numbers too (story 08-05, `PayoutNumber`): « Versements » of the seller,
 * the holder's name check, the notices, and what a deleted owner leaves (`forgetPayoutNumbers`);
 * with `phone-verification/public`, `notifications/public` and `shops/public`.
 *
 * The refunds that start by themselves (story 08-07, `refunds/`): `RefundSweeps` every minute, their
 * `DisbursementHooks`, and the reader's, the shop's and the owner's reading of them.
 *
 * And the release of the money held (story 08-13): 24 h after the handover, unless `disputes/public`
 * says a dispute is open or a refund owed. `ESCROW_RELEASE_HOURS` is read at start too.
 */
@Module({
  imports: [AuditModule, OrdersModule, AccountDeletionHooksModule, LedgerModule, IdentityProofModule, PhoneVerificationModule, NotificationsModule, PayoutNumberOwnerModule, LateOrdersModule, RefundViewsModule, PaymentProviderModule, ReconciliationModule],
  controllers: [PaymentsController, SellerPayoutNumberController, EscrowController, SellerEscrowController, SellerPayoutsController, OrderRefundsController, SellerOrderRefundsController],
  providers: [
    PaymentsService,
    PayingNumberLimit,
    OperationBook,
    PaymentSettlement,
    PaymentPoller,
    EscrowRelease,
    EscrowViews,
    Refunds,
    RefundSweeps,
    RefundHook,
    RefundNotices,
    DisbursementHooks,
    Disbursements,
    DisbursementBook,
    DisbursementJob,
    { provide: MONEY_OUT_CONFIG, useFactory: (provider: PaymentProvider) => moneyOutConfig(provider.name), inject: [PAYMENT_PROVIDER] },
    PayoutNumbers,
    PayoutCancelLimit,
    PayoutHolderChecks,
    PayoutNumberNotices,
    { provide: HOLDER_NAMES, useFactory: (provider: PaymentProvider) => createHolderNames(provider.name), inject: [PAYMENT_PROVIDER] },
    PayoutHook,
    PayoutBatch,
    { provide: PAYOUT_BATCH_CONFIG, useFactory: () => payoutBatchConfig() },
    PayoutNotices,
    NextPayout,
  ],
})
export class PaymentsModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly cancelGuards: OrderCancelGuards,
    private readonly ownerPayoutNumbers: OwnerPayoutNumbers,
    private readonly payoutNotices: PayoutNumberNotices,
    private readonly disbursementHooks: DisbursementHooks,
    private readonly payoutHook: PayoutHook,
    private readonly refundHook: RefundHook,
  ) {}

  onModuleInit(): void {
    this.disbursementHooks.register('SHOP', this.payoutHook);
    this.disbursementHooks.register('REFUND', this.refundHook);
    this.hooks.register((tx, userId) => forgetPayer(tx, userId));
    this.hooks.registerLock((tx, userId) => lockPayoutNumbers(tx, userId));
    this.hooks.register((tx, userId) => forgetPayoutNumbers(tx, userId));
    this.ownerPayoutNumbers.onConfirmed((tx, row) => this.payoutNotices.confirmed(tx, row));
    this.ownerPayoutNumbers.onBlocked((tx, row) => this.payoutNotices.blocked(tx, row));
    // Read under the order's lock, which « Payer » takes too before it writes its operation.
    this.cancelGuards.register(async (tx, orderId) => (await tx.providerOperation.count({ where: { kind: 'COLLECT', state: { not: 'CANCELLED' }, intent: { orderId, purpose: 'COLLECTION' } } })) > 0);
  }
}
