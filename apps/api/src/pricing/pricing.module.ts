import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { PricingSettings } from './pricing-settings.service.js';
import { Pricing } from './pricing.service.js';

/** A leaf (story 08-03): prisma, common and the journal only, so that `cart`, `orders` and later `payments` read it without a cycle. */
@Module({
  imports: [AuditModule],
  providers: [Pricing, PricingSettings],
  exports: [Pricing, PricingSettings],
})
export class PricingModule {}
