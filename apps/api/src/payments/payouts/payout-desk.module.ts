import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/public/index.js';
import { DisbursementDoorsModule } from '../disbursements/disbursement-doors.module.js';
import { PayoutDesk } from './payout-desk.service.js';

/** « Le bureau des versements » (story 08-19), without a controller: the desk imports it. */
@Module({
  imports: [AuditModule, DisbursementDoorsModule],
  providers: [PayoutDesk],
  exports: [PayoutDesk],
})
export class PayoutDeskModule {}
