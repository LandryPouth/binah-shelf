import { Module } from '@nestjs/common';
import { Pricing } from './pricing.service.js';

/** A leaf (story 08-03): prisma and common only, so that `cart`, `orders` and later `payments` read it without a cycle. */
@Module({
  providers: [Pricing],
  exports: [Pricing],
})
export class PricingModule {}
