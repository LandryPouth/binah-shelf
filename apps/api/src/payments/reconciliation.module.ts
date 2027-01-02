import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { PaymentProviderModule } from './provider/payment-provider.module.js';
import { MoneyView } from './reconciliation/money-view.service.js';
import { ReconciliationJob } from './reconciliation/reconciliation-job.service.js';
import { Reconciliation } from './reconciliation/reconciliation.service.js';

/**
 * The night's comparison with MMGate's balance and the owner's « Argent » (story 08-09).
 * Controller-free, as `LateOrdersModule`: the desk imports it, not `PaymentsModule` (rule C3).
 * It moves no money.
 */
@Module({
  imports: [AuditModule, PaymentProviderModule],
  providers: [Reconciliation, ReconciliationJob, MoneyView],
  exports: [MoneyView, Reconciliation, ReconciliationJob],
})
export class ReconciliationModule {}
