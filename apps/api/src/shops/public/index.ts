/**
 * What other API modules may use from `shops` (boundaries of epic 03): the admin's review,
 * for `admin`, and the « approved shop » predicate, for the catalogue seam
 * (`catalog/in-stock-copies.ts`) and the payable number of `payments` (story 08-05) only; the storefront (stories 03-07, 04-11), for `seller`; the caller's own approved shop, for `listings` (story 04-02), and its own shop whatever its
 * status, for reading its copies (story 04-06); the proposing shops of
 * book references, for `admin` (story 04-05); the delivery settings, for `seller`, and the
 * modes a reader can pick (`deliveryOptions`, `offerHandovers`), for `orders` and the catalogue
 * seam, and the pause a cart refuses a copy on (`ordersPausedUntil`, through the catalogue seam) (story 07-03), and the checkout's own reading of them with zone ids (`checkoutOptions`, story 07-04), the price of each district (`districtGrid`, `priceOfDistrict`, story 07-08); an order's pickup point, for `orders` (story 07-01); a shop's WhatsApp number once an order is accepted, for `orders` (story 11-08); suspending and reinstating a shop, for `moderation`, and the owner's own suspension, for `seller` (story 10-03); the names of shops a journal line is about, for `admin` (story 10-02). Everything else is
 * internal.
 */
export { approvedShop, approvedShopBySlug, inApprovedShop } from './approved-shop.js';
export { ownApprovedOrSuspendedShop, ownApprovedShop, type OwnApprovedShop, ownShop, type OwnShop, ownUnsuspendedShop, shopNotApproved } from '../own-shop.js';
export { ShopReviewModule } from '../shop-review.module.js';
export { ShopReviewService, SHOP_QUEUE_MAX } from '../shop-review.service.js';
export {
  ApproveShopDto,
  QueuedShopDto,
  RefuseShopDto,
  RequestShopChangesDto,
  ReviewedShopDto,
  SetShopCheckDto,
  ShopApplicationDetailDto,
  ShopApplicationListDto,
  ShopApplicationsQueryDto,
  ShopCheck,
  ShopChecksDto,
} from '../shop-review.dto.js';
export { StorefrontModule } from '../storefront.module.js';
export { StorefrontService } from '../storefront.service.js';
export { SellerStoreDto, UpdateStorefrontDto } from '../storefront.dto.js';
export { shopContacts, type ShopContact } from '../shop-contacts.js';
export { type ShopLabel, shopLabels } from '../shop-labels.js';
export { DeliverySettingsModule } from '../delivery-settings.module.js';
export { DeliverySettingsService } from '../delivery-settings.service.js';
export { PutDeliveryZonesDto, PutOrdersPauseDto, PutPickupDto, SellerDeliveryDto } from '../delivery-settings.dto.js';
export {
  checkoutOptions,
  type CheckoutDeliveryOptions,
  type CheckoutZone,
  deliveryOptions,
  type DeliveryOptions,
  offerHandovers, type OfferHandover, ordersPausedUntil, type ZoneOption } from '../delivery-options.js';
export { districtKey, type Pause, type PickupSlot } from '../delivery-rules.js';
export { districtGrid, type DistrictGrid, type DistrictPrice, priceOfDistrict, type RestPrice, type ZonedDistrictGrid } from '../district-grid.js';
export { shopPickup, type ShopPickup, shopSlugs, shopWhatsApp } from '../shop-pickup.js';
export { ShopSuspensionModule } from '../shop-suspension.module.js';
export {
  type ListedShop,
  SHOP_LIST_PAGE,
  SHOP_LIST_PAGE_MAX,
  SHOP_REINSTATED,
  SHOP_SUSPENDED,
  ShopSuspensionService,
  type ShopStanding,
  SUSPENSION_REASON_MAX,
  SUSPENSION_REASON_MIN,
  type Suspension,
} from '../shop-suspension.service.js';
export { SellerSuspensionDto } from '../shop-suspension.dto.js';
// The connected home's « Dans votre ville » (story 11-07).
export { cityShops, type CityShops } from '../home-read.js';
