import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { OwnerHandover } from './owner-handover.service.js';

/**
 * The owner's handover by hand (story 09-03), for the admin desk: a module of its own with no
 * controller, so the desk importing it reaches none of the readers' or the shops' order routes
 * (rule C3, `roles-coverage.spec.ts`). It imports no notifications either (their module has
 * controllers): `OrdersModule` registers the reader's « Colis remis » on `OwnerHandover` at init.
 */
@Module({
  imports: [AuditModule],
  providers: [OwnerHandover],
  exports: [OwnerHandover],
})
export class OwnerHandoverModule {}
