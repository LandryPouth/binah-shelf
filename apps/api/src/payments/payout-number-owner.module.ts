import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { OwnerPayoutNumbers } from './owner-payout-numbers.service.js';

/**
 * The admin's payout numbers to decide (story 08-05), for the admin desk. Controller-free like
 * 09-05's `OwnerDisputesModule`: every module the admin space imports counts as the admin space
 * (rule C3), so it imports neither `PaymentsModule` (the reader's and the seller's routes) nor
 * notifications: `PaymentsModule` registers on `OwnerPayoutNumbers` who is told.
 */
@Module({
  imports: [AuditModule],
  providers: [OwnerPayoutNumbers],
  exports: [OwnerPayoutNumbers],
})
export class PayoutNumberOwnerModule {}
