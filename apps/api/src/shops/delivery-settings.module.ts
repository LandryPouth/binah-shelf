import { Module } from '@nestjs/common';
import { DeliverySettingsService } from './delivery-settings.service.js';

/**
 * « Réglages » › Livraison, Retrait & horaires (story 07-03), imported by `SellerModule`. No
 * controller here: the seller space holds the routes under its own `@Roles` (roles-coverage.spec.ts).
 */
@Module({
  providers: [DeliverySettingsService],
  exports: [DeliverySettingsService],
})
export class DeliverySettingsModule {}
