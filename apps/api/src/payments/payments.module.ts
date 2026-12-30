import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { OrdersModule } from '../orders/public/index.js';
import { OperationBook } from './operation-book.js';
import { PaymentPoller } from './payment-poller.service.js';
import { PaymentSettlement } from './payment-settlement.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PAYMENT_PROVIDER } from './provider/payment-provider.js';
import { createPaymentProvider } from './provider/provider.config.js';

/**
 * Payments (epic 08): a reader's Mobile Money payment of an order, asked by « Payer » and confirmed
 * by the polling job alone. Owns the provider adapter (`provider/`), `PaymentIntent` and
 * `ProviderOperation` (`payments-writes.spec.ts`). Uses `orders/public`, `audit/public`,
 * `identity/public`, prisma and common (`payments-boundaries`); others use only `payments/public`.
 * The provider is read once at start: a wrong or missing variable stops the API, naming it.
 */
@Module({
  imports: [AuditModule, OrdersModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, OperationBook, PaymentSettlement, PaymentPoller, { provide: PAYMENT_PROVIDER, useFactory: () => createPaymentProvider() }],
})
export class PaymentsModule {}
