import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { OwnerDisputes } from './owner-disputes.service.js';

/**
 * The owner's « Litiges » (story 09-05), for the admin desk. Controller-free like 09-03's
 * `OwnerHandoverModule`: every module the admin space imports counts as the admin space (rule C3,
 * `roles-coverage.spec.ts`), so it imports neither `DisputesModule` (the parties' routes) nor
 * notifications (their module has controllers): `DisputesModule` registers the `DISPUTE_DECIDED`
 * message on `OwnerDisputes` at init.
 */
@Module({
  imports: [AuditModule],
  providers: [OwnerDisputes],
  exports: [OwnerDisputes],
})
export class OwnerDisputesModule {}
