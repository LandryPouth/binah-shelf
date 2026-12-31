import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { OrderCancelGuards, OrdersModule } from '../orders/public/index.js';
import { DisbursementBook } from './disbursements/disbursement-book.js';
import { DisbursementHooks } from './disbursements/disbursement-hooks.js';
import { DisbursementJob } from './disbursements/disbursement-job.service.js';
import { Disbursements } from './disbursements/disbursements.service.js';
import { MONEY_OUT_CONFIG, moneyOutConfig } from './disbursements/money-out.config.js';
import { OperationBook } from './operation-book.js';
import { PayingNumberLimit } from './paying-number-limit.js';
import { forgetPayer } from './payer-number.js';
import { PaymentPoller } from './payment-poller.service.js';
import { PaymentSettlement } from './payment-settlement.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './provider/payment-provider.js';
import { createPaymentProvider } from './provider/provider.config.js';

/**
 * Payments (epic 08): a reader's Mobile Money payment of an order, asked by « Payer » and confirmed
 * by the polling job alone. Owns the provider adapter (`provider/`), `PaymentIntent` and
 * `ProviderOperation` (`payments-writes.spec.ts`). Uses `orders/public`, `audit/public`,
 * `identity/public`, prisma and common (`payments-boundaries`); others use only `payments/public`.
 * The provider is read once at start: a wrong or missing variable stops the API, naming it.
 * It registers what a deleted account keeps (`forgetPayer`), and that an order whose payment is under
 * way, unknown or received is not cancelled by its reader (`OrderCancelGuards`).
 * The money going out (story 08-14, `disbursements/`): payouts and refunds leave through
 * `DisbursementJob` alone; 08-06 and 08-07 register their `DisbursementHooks` here. `MONEY_OUT` is
 * read once at start, as the provider is.
 */
@Module({
  imports: [AuditModule, OrdersModule, AccountDeletionHooksModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PayingNumberLimit,
    OperationBook,
    PaymentSettlement,
    PaymentPoller,
    DisbursementHooks,
    Disbursements,
    DisbursementBook,
    DisbursementJob,
    { provide: PAYMENT_PROVIDER, useFactory: () => createPaymentProvider() },
    { provide: MONEY_OUT_CONFIG, useFactory: (provider: PaymentProvider) => moneyOutConfig(provider.name), inject: [PAYMENT_PROVIDER] },
  ],
})
export class PaymentsModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly cancelGuards: OrderCancelGuards,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => forgetPayer(tx, userId));
    // Read under the order's lock, which « Payer » takes too before it writes its operation.
    this.cancelGuards.register(async (tx, orderId) => (await tx.providerOperation.count({ where: { kind: 'COLLECT', state: { not: 'CANCELLED' }, intent: { orderId, purpose: 'COLLECTION' } } })) > 0);
  }
}
