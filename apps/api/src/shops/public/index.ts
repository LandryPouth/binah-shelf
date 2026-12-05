/**
 * What other API modules may use from `shops` (boundaries of epic 03): the admin's review,
 * for `admin`, and the « approved shop » predicate, for the catalogue seam
 * (`catalog/in-stock-copies.ts`) only; the storefront's change requests (story 03-07), for `seller`
 * and `admin`; the caller's own approved shop, for `listings` (story 04-02), and its own shop whatever its
 * status, for reading its copies (story 04-06); the proposing shops of
 * book references, for `admin` (story 04-05). Everything else is internal.
 */
export { approvedShop, inApprovedShop } from './approved-shop.js';
export { ownApprovedShop, type OwnApprovedShop, ownShop } from '../own-shop.js';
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
export { StoreChangeRequestsModule } from '../store-change-requests.module.js';
export { StoreChangeRequestsService } from '../store-change-requests.service.js';
export {
  CreateStoreChangeRequestDto,
  RefuseStoreChangeDto,
  SellerStoreDto,
  StoreChangeDetailDto,
  StoreChangeQueueDto,
  StoreChangeRequestDto,
  StoreChangeRequestListDto,
} from '../store-change-requests.dto.js';
export { shopContacts, type ShopContact } from '../shop-contacts.js';
