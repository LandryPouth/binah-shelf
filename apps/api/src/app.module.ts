import { Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { trustedHops } from './common/client-ip.js';
import { AppThrottlerGuard } from './common/throttler/app-throttler.guard.js';
import { throttlerOptions } from './common/throttler/throttler-options.js';
import { ignoredLimitOverrides } from './common/throttler/per-user-limits.js';

// Refused at startup rather than read as 0 on every request.
trustedHops();
// A per-account limit raised outside development and test is ignored; say so once (review 14-03 rounds 1 and 2).
for (const variable of ignoredLimitOverrides())
  new Logger('Throttler').warn(`${variable} is ignored outside development and test: the per-account limit keeps its default`);
import { HealthModule } from './health/health.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { ListingsModule } from './listings/listings.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ReportingModule } from './common/reporting/reporting.module.js';
import { PhoneVerificationModule } from './phone-verification/public/index.js';
import { SellerModule } from './seller/seller.module.js';
import { ShelfModule } from './shelf/public/index.js';
import { NotificationsModule } from './notifications/public/index.js';
import { RequestsModule } from './requests/public/index.js';
import { HomeModule } from './home/public/index.js';
import { SupportModule } from './support/public/index.js';
import { ModerationModule } from './moderation/public/index.js';
import { DisputesModule } from './disputes/public/index.js';
import { RatingsModule, ReliabilityModule } from './reputation/public/index.js';
import { CartModule } from './cart/public/index.js';
import { OrdersModule } from './orders/public/index.js';
import { PaymentsModule } from './payments/public/index.js';
import { PublicPricingModule } from './pricing/public/index.js';
import { ShopsModule } from './shops/shops.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Daily jobs (identity/session-cleanup.service.ts).
    ScheduleModule.forRoot(),
    // 120 requests a minute per client address; THROTTLE_LIMIT raises it for load scripts. Per
    // client (common/client-ip.ts): without it, every visitor coming through the web server would
    // share one bucket. Plus the per-user limits of story 14-03 (common/throttler/per-user-limits.ts).
    ThrottlerModule.forRoot(throttlerOptions()),
    PrismaModule,
    ReportingModule,
    HealthModule,
    CatalogModule,
    IdentityModule,
    ShelfModule,
    NotificationsModule,
    RequestsModule,
    HomeModule,
    SupportModule,
    ModerationModule,
    DisputesModule,
    RatingsModule,
    CartModule,
    OrdersModule,
    PaymentsModule,
    PublicPricingModule,
    ReliabilityModule,
    PhoneVerificationModule,
    ShopsModule,
    SellerModule,
    ListingsModule,
    InventoryModule,
    AdminModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: AppThrottlerGuard }],
})
export class AppModule {}
