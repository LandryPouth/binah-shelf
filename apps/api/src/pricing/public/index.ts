/**
 * What other API modules may use from `pricing` (story 08-03): the rates now, and the one
 * calculation of the service fees, the shop's share and a refund's part of the fees.
 */
export { PricingModule } from '../pricing.module.js';
export { Pricing } from '../pricing.service.js';
export { type Rates, refundedFees, type ServiceFees, serviceFees, shopShareXaf } from '../service-fees.js';
export { BUYER_SHARE_BPS_DEFAULT, commissionRateBps, providerFeeBps } from '../pricing.config.js';
