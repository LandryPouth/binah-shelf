import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/public/index.js';
import { PaymentProviderModule } from '../provider/payment-provider.module.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../provider/payment-provider.js';
import { DisbursementHooks } from './disbursement-hooks.js';
import { Disbursements } from './disbursements.service.js';
import { MONEY_OUT_CONFIG, moneyOutConfig } from './money-out.config.js';

/**
 * The doors of the money going out (story 08-14), their hooks and the switch, without a controller:
 * `PaymentsModule` registers the hooks and runs the job; the desk's « Versements » (story 08-19)
 * imports this one, not `PaymentsModule` (rule C3), and shares the same hooks.
 */
@Module({
  imports: [AuditModule, PaymentProviderModule],
  providers: [DisbursementHooks, Disbursements, { provide: MONEY_OUT_CONFIG, useFactory: (provider: PaymentProvider) => moneyOutConfig(provider.name), inject: [PAYMENT_PROVIDER] }],
  exports: [DisbursementHooks, Disbursements, MONEY_OUT_CONFIG],
})
export class DisbursementDoorsModule {}
