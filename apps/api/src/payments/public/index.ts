/** What other API modules may use from `payments` (epic 08 boundaries): the module to import. */
export { PaymentsModule } from '../payments.module.js';
// The polling job and the provider's token, for the e2e of story 08-01 only (it reads the provider at a chosen time).
export { PAYMENT_POLL_JOB, PaymentPoller } from '../payment-poller.service.js';
export { PAYMENT_PROVIDER, type PaymentProvider, ProviderUnreachable } from '../provider/payment-provider.js';
