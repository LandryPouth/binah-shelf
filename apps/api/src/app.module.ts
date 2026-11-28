import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { CatalogModule } from './catalog/catalog.module.js';
import { clientIp } from './common/client-ip.js';
import { HealthModule } from './health/health.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // 120 requests a minute per client; THROTTLE_LIMIT raises it for load scripts.
    // The client is read behind TRUST_PROXY_HOPS proxies (common/client-ip.ts): without
    // it, every visitor coming through the web rewrite would share one bucket.
    ThrottlerModule.forRoot({
      throttlers: [
        { ttl: 60_000, limit: Number(process.env.THROTTLE_LIMIT) || 120 },
      ],
      getTracker: (req) => clientIp(req),
    }),
    PrismaModule,
    HealthModule,
    CatalogModule,
    IdentityModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
