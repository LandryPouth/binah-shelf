import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { OwnerDisputesModule } from '../disputes/public/index.js';
import { OwnerHandoverModule } from '../orders/public/index.js';
import { PhoneCallbacksModule } from '../phone-verification/public/index.js';
import { LateOrdersModule, OwnerEntriesModule, PayoutDeskModule, PayoutNumberOwnerModule, ReconciliationModule, RefundViewsModule } from '../payments/public/index.js';
import { PricingModule } from '../pricing/public/index.js';
import { RequestModerationModule } from '../requests/public/index.js';
import { ShopReviewModule } from '../shops/public/index.js';
import { ContentTranslationModule } from '../translation/public/index.js';
import { IsbnFactsModule } from '../catalog/public/index.js';
import { AdminDisputesController } from './disputes.controller.js';
import { AdminEscrowController } from './escrow.controller.js';
import { AdminMoneyOutController } from './money-out.controller.js';
import { AdminPayoutsController } from './payouts.controller.js';
import { AdminMoneyController } from './money.controller.js';
import { AdminRefundsController } from './refunds.controller.js';
import { CallbackRequestsController } from './callback-requests.controller.js';
import { IsbnFactsController } from './isbn-facts.controller.js';
import { AdminRequestsController } from './requests.controller.js';
import { JournalController } from './journal.controller.js';
import { JournalService } from './journal.service.js';
import { AdminOrdersController } from './orders.controller.js';
import { AdminOwnerEntriesController } from './owner-entries.controller.js';
import { AdminPingController } from './ping.controller.js';
import { AdminPricingController } from './pricing.controller.js';
import { ShopApplicationsController } from './shop-applications.controller.js';
import { TranslationController } from './translation.controller.js';
import { AdminPayoutNumbersController } from './payout-numbers.controller.js';

/** The admin desk (epic 10). Every controller here carries `@Roles('ADMIN')`. */
@Module({
  imports: [ShopReviewModule, PhoneCallbacksModule, ContentTranslationModule, RequestModerationModule, AuditModule, IsbnFactsModule, OwnerHandoverModule, OwnerDisputesModule, PayoutNumberOwnerModule, PricingModule, OwnerEntriesModule, LateOrdersModule, PayoutDeskModule, ReconciliationModule, RefundViewsModule],
  controllers: [
    AdminPingController,
    ShopApplicationsController,
    CallbackRequestsController,
    TranslationController,
    AdminRequestsController,
    JournalController,
    IsbnFactsController,
    AdminOrdersController,
    AdminDisputesController,
    AdminPayoutNumbersController,
    AdminPricingController,
    AdminOwnerEntriesController,
    AdminEscrowController,
    AdminMoneyOutController,
    AdminPayoutsController,
    AdminMoneyController,
    AdminRefundsController,
  ],
  providers: [JournalService],
})
export class AdminModule {}
