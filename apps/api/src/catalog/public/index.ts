/**
 * What other API modules may use from `catalog` (boundaries of epic 04): the sellers' edition
 * search and an edition's work, for `listings` (story 04-02); a seller's proposal of a missing
 * book and its correction while it waits (story 04-04), run inside the caller's transaction; the
 * desk's reads and decisions on a proposed reference (story 04-05), for `admin`, and the photo
 * allow-list, for `listings` (the desk's thumbnails). « Mes livres » (story 04-06): whether a
 * copy's edition lets it be published again, the other shops' price range, the in-stock rule
 * for a copy already read (`hasStock`), and the references a draft's edition change locks.
 * The shelf's `CatalogCopiesService` predates this surface (its own rule in
 * .dependency-cruiser.cjs). Everything else is internal.
 */
export { CatalogModule } from '../catalog.module.js';
export { EditionSearchModule } from '../edition-search.module.js';
export {
  editionOfWork,
  type EditionOfWork,
  editionToPublish,
  type EditionToPublish,
  lockReferences,
  referenceDecided,
  SELLER_EDITIONS_MAX,
  SellerEditionsService,
} from '../seller-editions.service.js';
export { SellerEditionDto, SellerEditionsDto } from '../seller-editions.dto.js';
export { readSearchQuery } from '../search-query.js';
export { type EditionProposal, patchPendingEdition, PROPOSALS_PER_DAY, proposeEdition, type ProposedEdition, type SharedWithOtherShops } from '../edition-proposals.js';
export { EditionPatchDto, ProposedEditionDto, ProposedWorkDto, REFERENCE_RULES } from '../edition-proposal.dto.js';
export {
  approveEdition,
  approvedEditionTarget,
  correctEdition,
  lockPendingEdition,
  lockWorks,
  type MergeTarget,
  moveEditionToWork,
  type ReferenceCorrection,
  referenceNotFound,
  referenceNotPending,
  refuseEdition,
  removeMergedEdition,
  type ReviewedEdition,
} from '../edition-review.js';
export { deskReference, type DeskReference, type DuplicateOf, pendingReferenceCount, pendingReferences, type QueuedReference, REFERENCE_QUEUE_MAX } from '../desk-references.js';
export { allowedPhotoUrl } from '../search.service.js';
export { othersPriceRange, PRICE_RANGE_MIN_SHOPS, type PriceRange } from '../price-range.js';
export { hasStock } from '../in-stock-copies.js';
