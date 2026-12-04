/**
 * What other API modules may use from `catalog` (boundaries of epic 04): the sellers' edition
 * search and an edition's work, for `listings` (story 04-02). The shelf's
 * `CatalogCopiesService` predates this surface (its own rule in .dependency-cruiser.cjs).
 * Everything else is internal.
 */
export { CatalogModule } from '../catalog.module.js';
export { editionOfWork, type EditionOfWork, SELLER_EDITIONS_MAX, SellerEditionsService } from '../seller-editions.service.js';
export { SellerEditionDto, SellerEditionsDto } from '../seller-editions.dto.js';
export { readSearchQuery } from '../search-query.js';
