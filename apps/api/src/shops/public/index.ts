/**
 * What other API modules may use from `shops` (boundaries of epic 03): the admin's review,
 * for `admin`, and the « approved shop » predicate, for the catalogue seam
 * (`catalog/in-stock-copies.ts`) only; the storefront (stories 03-07, 04-11), for `seller`; the caller's own approved shop, for `listings` (story 04-02), and its own shop whatever its
 * status, for reading its copies (story 04-06); the proposing shops of
 * book references, for `admin` (story 04-05); an order's pickup point, for `orders` (story 07-01).
 * Everything else is internal.
 */
export { approvedShop, inApprovedShop } from './approved-shop.js';
export { ownApprovedShop, type OwnApprovedShop, ownShop, type OwnShop, shopNotApproved } from '../own-shop.js';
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
export { shopPickup, type ShopPickup } from '../shop-pickup.js';
