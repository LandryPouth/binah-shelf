import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { LedgerModule } from '../ledger/public/index.js';
import { OrderCancelGuards, OrdersModule } from '../orders/public/index.js';
import { OperationBook } from './operation-book.js';
import { PayingNumberLimit } from './paying-number-limit.js';
import { forgetPayer } from './payer-number.js';
import { PaymentPoller } from './payment-poller.service.js';
import { PaymentSettlement } from './payment-settlement.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PAYMENT_PROVIDER } from './provider/payment-provider.js';
import { createPaymentProvider } from './provider/provider.config.js';

/**
 * Payments (epic 08): a reader's Mobile Money payment of an order, asked by « Payer » and confirmed
 * by the polling job alone. Owns the provider adapter (`provider/`), `PaymentIntent` and
 * `ProviderOperation` (`payments-writes.spec.ts`), and `OrderEscrow`; the money of each success is
 * booked through `ledger/public` (story 08-04). Uses `orders/public`, `audit/public`,
 * `identity/public`, prisma and common (`payments-boundaries`); others use only `payments/public`.
 * The provider is read once at start: a wrong or missing variable stops the API, naming it.
 * It registers what a deleted account keeps (`forgetPayer`), and that an order whose payment is under
 * way, unknown or received is not cancelled by its reader (`OrderCancelGuards`).
 */
@Module({
  imports: [AuditModule, OrdersModule, AccountDeletionHooksModule, LedgerModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, PayingNumberLimit, OperationBook, PaymentSettlement, PaymentPoller, { provide: PAYMENT_PROVIDER, useFactory: () => createPaymentProvider() }],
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
