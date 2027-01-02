import { Module } from '@nestjs/common';
import { PAYMENT_PROVIDER } from './payment-provider.js';
import { createPaymentProvider } from './provider.config.js';

/**
 * The environment's provider, once for the API (story 08-09: `PaymentsModule` and
 * `ReconciliationModule` both read it). A wrong or missing variable stops the API, naming it.
 */
@Module({
  providers: [{ provide: PAYMENT_PROVIDER, useFactory: () => createPaymentProvider() }],
  exports: [PAYMENT_PROVIDER],
})
export class PaymentProviderModule {}
