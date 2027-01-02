import { Module } from '@nestjs/common';
import { RefundViews } from './refund-views.service.js';

/** Reading refunds (story 08-07), controller-free as `LateOrdersModule`: the admin desk imports it. */
@Module({
  providers: [RefundViews],
  exports: [RefundViews],
})
export class RefundViewsModule {}
