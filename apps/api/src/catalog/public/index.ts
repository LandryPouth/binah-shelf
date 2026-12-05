/**
 * What other API modules may use from `catalog` (boundaries of epic 04): the sellers' edition
 * search and an edition's work, for `listings` (story 04-02); a seller's proposal of a missing
 * book and its correction while it waits (story 04-04), run inside the caller's transaction.
 * The shelf's `CatalogCopiesService` predates this surface (its own rule in
 * .dependency-cruiser.cjs). Everything else is internal.
 */
export { CatalogModule } from '../catalog.module.js';
export { editionOfWork, type EditionOfWork, SELLER_EDITIONS_MAX, SellerEditionsService } from '../seller-editions.service.js';
export { SellerEditionDto, SellerEditionsDto } from '../seller-editions.dto.js';
export { readSearchQuery } from '../search-query.js';
export { type EditionProposal, patchPendingEdition, PROPOSALS_PER_DAY, proposeEdition, type ProposedEdition, type SharedWithOtherShops } from '../edition-proposals.js';
export { EditionPatchDto, ProposedEditionDto, ProposedWorkDto, REFERENCE_RULES } from '../edition-proposal.dto.js';
