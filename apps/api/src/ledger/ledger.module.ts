import { Module } from '@nestjs/common';
import { Ledger } from './ledger.service.js';

/**
 * The ledger (story 08-04): a leaf, `prisma` and the generated client only (`ledger-boundaries`).
 * The caller writes the journal. Only `payments` and `admin` use it, through `ledger/public`.
 */
@Module({
  providers: [Ledger],
  exports: [Ledger],
})
export class LedgerModule {}
