import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/public/index.js';
import { LedgerModule } from '../../ledger/public/index.js';
import { OwnerEntries } from './owner-entries.service.js';

/**
 * The owner's fees and withdrawals (story 08-16), for the admin desk. Controller-free, like the other
 * modules the admin space imports (rule C3): `PaymentsModule`'s routes are the reader's and the seller's.
 */
@Module({
  imports: [AuditModule, LedgerModule],
  providers: [OwnerEntries],
  exports: [OwnerEntries],
})
export class OwnerEntriesModule {}
