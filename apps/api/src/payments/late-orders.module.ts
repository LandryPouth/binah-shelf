import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { LateOrders } from './late-orders.service.js';

/**
 * The paid orders not handed over after 7 days (story 08-13), for the admin desk and the release
 * job. Controller-free like `PayoutNumberOwnerModule`: every module the admin space imports counts
 * as the admin space (rule C3), so the desk does not import `PaymentsModule`.
 */
@Module({
  imports: [AuditModule],
  providers: [LateOrders],
  exports: [LateOrders],
})
export class LateOrdersModule {}
