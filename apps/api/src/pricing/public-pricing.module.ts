import { Module } from '@nestjs/common';
import { PricingController } from './pricing.controller.js';
import { PricingModule } from './pricing.module.js';

/**
 * The public route (story 08-12), apart from `PricingModule`: `admin` imports that one, and a
 * controller it brought along would count as a route of the guichet (rule C3).
 */
@Module({ imports: [PricingModule], controllers: [PricingController] })
export class PublicPricingModule {}
