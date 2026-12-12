import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { clientIp, trustedHops } from './common/client-ip.js';

// Refused at startup rather than read as 0 on every request.
trustedHops();
import { HealthModule } from './health/health.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { ListingsModule } from './listings/listings.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ReportingModule } from './common/reporting/reporting.module.js';
import { PhoneVerificationModule } from './phone-verification/public/index.js';
import { SellerModule } from './seller/seller.module.js';
import { ShelfModule } from './shelf/shelf.module.js';
import { CartModule } from './cart/public/index.js';
import { OrdersModule } from './orders/public/index.js';
import { ShopsModule } from './shops/shops.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Daily jobs (identity/session-cleanup.service.ts).
    ScheduleModule.forRoot(),
    // 120 requests a minute per client; THROTTLE_LIMIT raises it for load scripts.
    // Per client (common/client-ip.ts): without it, every visitor coming through the web
    // server would share one bucket.
    ThrottlerModule.forRoot({
      throttlers: [
        { ttl: 60_000, limit: Number(process.env.THROTTLE_LIMIT) || 120 },
      ],
      getTracker: (req) => clientIp(req),
    }),
    PrismaModule,
    ReportingModule,
    HealthModule,
    CatalogModule,
    IdentityModule,
    ShelfModule,
    CartModule,
    OrdersModule,
    PhoneVerificationModule,
    ShopsModule,
    SellerModule,
    ListingsModule,
    InventoryModule,
    AdminModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
