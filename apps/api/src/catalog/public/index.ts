/**
 * What other API modules may use from `catalog` (boundaries of epic 04): the sellers' edition
 * search and an edition's work, for `listings` (story 04-02); the book a copy is, found or created
 * from what the shop typed, and an emptied one removed (story 04-07), inside the caller's transaction.
 * « Mes livres » (story 04-06): the other shops' price range, the in-stock rule for a copy already
 * read (`hasStock`), and the edition an edit of its book locks.
 * The shelf's `CatalogCopiesService` predates this surface (its own rule in
 * .dependency-cruiser.cjs). The reader's cart and order (story 07-01) read copies through it,
 * here: what a list shows (`copies`, `ListingCopyDto`) and what an order copies (`facts`); story
 * 07-02 adds the shop's « Aussi chez » (`shopSuggestions`) and its city (`CopyStoreDto`).
 * Story 15-01: an ISBN-13 checked (`isbn13Of`), for the editions' covers, which live in `listings/covers`
 * (the one module that talks to Cloudinary).
 * Story 15-07: a book's facts by ISBN (`IsbnFactsService`: the studio's lookup, the lock's
 * preparation before a write, the shops' reports, the owner's correction) and its source port.
 * Story 15-09: the editions whose ISBN starts with what the seller typed (`IsbnSuggestionsService`).
 * Story 16-03: `RecentSales`, where `orders` registers the copies of its paid orders (counts only).
 * Everything else is internal.
 */
export { CatalogModule } from '../catalog.module.js';
export { IsbnFactsModule } from '../isbn-facts/isbn-facts.module.js';
export { editionOfWork, type EditionOfWork, referenceDecided, SellerEditionsService } from '../seller-editions.service.js';
export { SellerEditionDto, SellerEditionsDto } from '../seller-editions.dto.js';
export { type IsbnSuggestion, IsbnSuggestionsService } from '../isbn-suggestions.service.js';
export { IsbnSuggestionDto, IsbnSuggestionsDto } from '../isbn-suggestions.dto.js';
export { readSearchQuery } from '../search-query.js';
export { bookJoined, type BookFields, lockLeftEdition, removeIfOrphan, resolveBook } from '../book-resolution.js';
// Story 15-11: the printings of one work. A write of a "Book" locks its works first; a request is
// answered by any printing, and the studio compares as the publish groups.
export { isPrintingOfWork, isWork, lockWorks, sameWork, worksOfBooks } from '../works.js';
export { BookFieldsDto } from '../book-fields.dto.js';
export { othersPriceRange, PRICE_RANGE_MIN_SHOPS, type PriceRange } from '../price-range.js';
export { COPY_PICTURE_URL, hasStock } from '../in-stock-copies.js';
export { bookIdOfSlug, type InStockOffer, inStockOffersOf } from '../book-offers-read.js';
export { CatalogCopiesService, type CopyFact, editionLabel } from '../catalog-copies.service.js';
export { ListingCopyDto } from '../catalog-copies.dto.js';
export { CopyStoreDto, StoreSummaryDto } from '../store-summary.dto.js';
export { OtherTitleDto } from '../title-aliases/title-alias.dto.js';
export { claimedTitles, linkTitles, releaseClaims, removeAlias as removeTitleAlias, setCopyOtherTitle, titleCandidates, titleSuggestions, vouchPublished } from '../title-aliases/title-aliases.js';
export { JoinTitlesDto, TitleCandidatesDto, TitleCandidatesQueryDto } from '../title-aliases/title-alias.dto.js';
export { TitleSuggestionsDto, TitleSuggestionsQueryDto } from '../title-aliases/title-alias.dto.js';
export { isbn13Of } from '../isbn.js';
export { IsbnFactsService, type FactsCorrection, type FactsReportRow, type IsbnLookup } from '../isbn-facts/isbn-facts.service.js';
export { OPEN_LIBRARY_ACCOUNT_SHARES, OPEN_LIBRARY_REQUESTS_PER_ACCOUNT_MINUTE, type Allowance } from '../isbn-facts/account-allowance.js';
export { AccountShareSpent, BookFactsSource, BookFactsUnavailable, FACT_NAMES, type BookFacts, type FactName, type FoundFacts } from '../isbn-facts/book-facts-source.js';
export {
  BookFactsDto,
  FactsCorrectionDto,
  FactsDismissDto,
  FactsReportBodyDto,
  FactsReportListDto,
  FactsReportRowDto,
  IsbnFactsLookupDto,
  FACTS_ORIGINS,
  LOOKUP_STATUSES,
} from '../isbn-facts/isbn-facts.dto.js';
export { RecentSales, type RecentSalesSource } from '../recent-sales.js';
// The connected home (story 11-07): the books behind the reader's copies and views, the books in stock its rules choose from, their cards, the new copies of the reader's shops.
export {
  bookCardsOf,
  bookFactsOf,
  booksOfCopies,
  type HomeBookFact,
  type HomeCopyFact,
  pickCandidates,
  type PickCandidateRow,
  type PickPool,
  shopArrivals,
  type ShopArrivals,
} from '../reader-home-read.js';
export { BookCardDto, PageLangQueryDto, type PageLanguage } from '../search.dto.js';
