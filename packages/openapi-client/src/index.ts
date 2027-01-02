import createClient from 'openapi-fetch';
import type { components, paths } from './schema.ts';

export type { components, paths } from './schema.ts';
export type BookPage = components['schemas']['BookPageDto'];
export type EditionCover = components['schemas']['EditionCoverDto'];
export type IsbnFactsLookup = components['schemas']['IsbnFactsLookupDto'];
/** Story 15-09: the catalogue editions the ISBN field offers while the seller types. */
export type IsbnSuggestion = components['schemas']['IsbnSuggestionDto'];
export type IsbnSuggestions = components['schemas']['IsbnSuggestionsDto'];
export type BookFacts = components['schemas']['BookFactsDto'];
export type FactName = components['schemas']['FactName'];
export type FactsOrigin = components['schemas']['FactsOrigin'];
export type FactsReportRow = components['schemas']['FactsReportRowDto'];
export type CoverCredit = components['schemas']['CoverCreditDto'];
export type BookOffer = components['schemas']['OfferDto'];
export type BookCondition = components['schemas']['BookCondition'];
/** A page of `GET /v1/search`: books in stock, one card per book (story 04-10). */
export type SearchResults = components['schemas']['SearchResultsDto'];
/** One book in stock: its shops and lowest price (search, live search, arrivals, « Du même rayon »). */
export type BookCard = components['schemas']['BookCardDto'];
/** A page of `GET /v1/search/copies`: a shop's copies in stock, one item per copy (story 04-10). */
export type CopyResults = components['schemas']['CopyResultsDto'];
/** One copy in stock, naming its shop (the home's example, a shop's shelf). */
export type SearchItem = components['schemas']['SearchItemDto'];
export type EditionLabel = components['schemas']['EditionLabelDto'];
export type SearchFacets = components['schemas']['SearchFacetsDto'];
export type SearchFacetCount = components['schemas']['SearchFacetCountDto'];
export type SearchFacetStore = components['schemas']['SearchFacetStoreDto'];
export type SuggestResults = components['schemas']['SuggestResultsDto'];
/** `GET /v1/shelf`: the signed-in reader's kept copies (story 06-06), sold out or not. */
export type Shelf = components['schemas']['ShelfDto'];
/** A kept copy, with the price it dropped from while its reader has not seen the drop (story 11-06). */
export type ShelfCopy = components['schemas']['ShelfItemDto'];
/** A copy as the catalog shows it (shop, price, stock): the cart's suggestions (story 07-01). */
export type ListingCopy = components['schemas']['ListingCopyDto'];
/** `GET /v1/me/home`: the signed-in reader's own home (story 11-07), never cached. */
export type ConnectedHome = components['schemas']['ConnectedHomeDto'];
/** A reader's taste (story 11-07): the 7 rayons, `ENGLISH`, `USED`. */
export type ReaderTaste = components['schemas']['ReaderTaste'];
export type Cart = components['schemas']['CartDto'];
export type CartLine = components['schemas']['CartLineDto'];
export type Order = components['schemas']['OrderDto'];
export type OrderItem = components['schemas']['OrderItemDto'];
export type OrderHandover = components['schemas']['OrderHandoverDto'];
/** « Mes commandes » (story 07-05): a page of the reader's orders, a row, an order's history, « Remettre dans le panier ». */
export type OrderList = components['schemas']['OrderListDto'];
export type OrderSummary = components['schemas']['OrderSummaryDto'];
export type OrderHistory = components['schemas']['OrderHistoryDto'];
export type BackToCart = components['schemas']['BackToCartDto'];
export type Checkout = components['schemas']['CheckoutDto'];
export type CheckoutOptions = components['schemas']['CheckoutOptionsDto'];
export type CheckoutZone = components['schemas']['CheckoutZoneDto'];
export type CheckoutSlot = components['schemas']['CheckoutSlotDto'];
export type SavedAddress = components['schemas']['SavedAddressDto'];
export type PlaceOrder = components['schemas']['PlaceOrderDto'];
/** `GET /v1/home`: the public home's shelf, arrivals, example copy and shops. */
export type HomeData = components['schemas']['HomeDto'];
/** The idle search page's shelves (story 16-03): « Les plus demandés » and one per rayon, each book with its badge. */
export type DiscoverData = components['schemas']['DiscoverDto'];
export type DiscoverBook = components['schemas']['DiscoverBookDto'];
export type DiscoverBadge = components['schemas']['DiscoverBadge'];
export type HomeBook = components['schemas']['HomeBookDto'];
export type HomeStore = components['schemas']['HomeStoreDto'];
/** The signed-in user (`/v1/auth/me`, sign-up, sign-in). */
export type SessionUser = components['schemas']['SessionUserDto'];
/** A reader's own shop application (`/v1/shop-application`, story 03-01). */
export type ShopApplication = components['schemas']['ShopApplicationDto'];
/** A shop application as the admin desk sees it (`/v1/admin/shop-applications`). */
export type ReviewedShop = components['schemas']['ReviewedShopDto'];
/** A row of the guichet (story 03-04): the application, its checks, whose it is. */
export type QueuedShop = components['schemas']['QueuedShopDto'];
/** `GET /v1/admin/shop-applications/{id}`: every field, the owner, the checks, the history. */
export type ShopApplicationDetail = components['schemas']['ShopApplicationDetailDto'];
export type ShopCheckState = components['schemas']['ShopCheckDto'];
export type ShopDecisionLine = components['schemas']['ShopDecisionDto'];
/** « Rappel demandé » on the guichet (`/v1/admin/callback-requests`). */
export type CallbackRequest = components['schemas']['CallbackRequestDto'];
/** « Traduction » of the admin desk (`/v1/admin/translation`, story 12-05): the switch, the costs, the circuit. */
export type TranslationOverview = components['schemas']['TranslationOverviewDto'];
/** « Réglages » of the admin desk (`/v1/admin/settings/pricing`, story 08-12): the rates, an example, the changes. */
export type PricingSettings = components['schemas']['PricingSettingsDto'];
/** The shop's part of the rates, public (`/v1/pricing`, story 08-12). */
export type PublicPricing = components['schemas']['PublicPricingDto'];
/** « Frais et retraits » of the desk (`/v1/admin/money/entries`, story 08-16): the owner's lines and what is theirs. */
export type OwnerEntries = components['schemas']['OwnerEntriesDto'];
export type OwnerEntry = components['schemas']['OwnerEntryDto'];
export type OwnerEntryPreview = components['schemas']['OwnerEntryPreviewDto'];
/** « Le bureau des versements » (story 08-19). */
export type MoneyOut = components['schemas']['MoneyOutDto'];
export type DeskPayout = components['schemas']['DeskPayoutDto'];
export type DeskPayoutList = components['schemas']['DeskPayoutListDto'];
export type ExpectedFee = components['schemas']['ExpectedFeeDto'];
/** Story 10-01: an idea of the help page, as the desk reads it, and the desk's list. */
export type Idea = components['schemas']['IdeaDto'];
export type IdeaList = components['schemas']['IdeaListDto'];
/** What a visitor sees of an approved shop (`/v1/stores/{slug}`). */
export type PublicStore = components['schemas']['PublicStoreDto'];
export type PublicStoreList = components['schemas']['PublicStoreListDto'];
export type PublicStoreListItem = components['schemas']['PublicStoreListItemDto'];
export type StoreSpeciality = components['schemas']['StoreSpeciality'];
export type StockCondition = components['schemas']['StockCondition'];
export type City = components['schemas']['City'];
/** « Ma vitrine » (stories 03-07, 04-11): the seller's live shop (`GET`/`PATCH /v1/seller/store`). */
export type SellerStore = components['schemas']['SellerStoreDto'];
/** What a reader reads of a shop, as the seller changes it. */
export type StoreProfile = Omit<SellerStore, 'slug' | 'status'>;
/** The new values a `PATCH /v1/seller/store` writes at once. */
export type StoreChanges = components['schemas']['StoreChangesDto'];
/** The one error shape of the API: `{ error: { code, message, details?, requestId } }`. */
export type ApiErrorBody = components['schemas']['ApiErrorDto'];

/** A typed client of the Binah Shelf API, generated from `apps/api/openapi.json`. */
export function createApiClient(baseUrl: string, init?: { fetch?: typeof fetch; headers?: Record<string, string> }) {
  return createClient<paths>({ baseUrl, ...init });
}

export type ApiClient = ReturnType<typeof createApiClient>;
/** Story 04-02: a seller's copy, the catalogue's editions as a seller finds them, and the shop the copies go to. */
export type SellerListing = components['schemas']['SellerListingDto'];
export type CreateListing = components['schemas']['CreateListingDto'];
export type SellerEdition = components['schemas']['SellerEditionDto'];
export type ListingShop = components['schemas']['ListingShopDto'];
/** A copy's photos (story 04-03): the signed upload, a ready photo, whether photos can be sent. */
export type PhotoUploadTicket = components['schemas']['PhotoUploadTicketDto'];
export type PhotoUpload = components['schemas']['PhotoUploadDto'];
export type PhotoUploadsAvailability = components['schemas']['PhotoUploadsAvailabilityDto'];
/** Story 04-07: the book of a copy as the one form sends it (title and author, the rest optional). */
export type BookFields = components['schemas']['BookFieldsDto'];
export type Rayon = components['schemas']['Rayon'];
/** « Mes livres » (story 04-06): the seller's copies and where each stands, a change, the other shops' price range. */
export type MyListing = components['schemas']['MyListingDto'];
/** A copy's other-language title (story 15-03): what the seller typed, while it is live. */
export type OtherTitle = components['schemas']['OtherTitleDto'];
/** One title the form offers under « Ce livre existe aussi en … » (story 15-03). */
export type TitleSuggestion = components['schemas']['TitleSuggestionDto'];
/** A book's other title on its page (story 15-03), with the linked book's slug while on sale. */
export type BookPageTitle = components['schemas']['BookPageTitleDto'];
/** Story 15-16: the books the owner can join to a title, by the same author in the other language. */
export type TitleCandidates = components['schemas']['TitleCandidatesDto'];
export type TitleCandidate = components['schemas']['TitleCandidateDto'];
/** The other title a search matched (story 15-03). */
export type MatchedAlias = components['schemas']['MatchedAliasDto'];
export type MyListingState = components['schemas']['MyListingState'];
export type UpdateListing = components['schemas']['UpdateListingDto'];
export type PriceRange = components['schemas']['PriceRangeDto'];
/** Story 05-01: « Corriger un stock » (`POST /v1/seller/listings/{id}/stock-movements`), its reason and its answer. */
export type StockReason = components['schemas']['StockReason'];
export type CreateStockMovement = components['schemas']['CreateStockMovementDto'];
export type StockCorrection = components['schemas']['StockCorrectionDto'];
/** Story 05-03: the stock history (`GET /v1/seller/stock-movements`, `GET /v1/seller/listings/{id}/stock-movements`). */
export type StockMovementType = components['schemas']['StockMovementType'];
export type StockHistoryLine = components['schemas']['StockHistoryLineDto'];
export type StockHistoryPage = components['schemas']['StockHistoryPageDto'];
/** Story 05-04: « Stock bas », « Épuisés », « Réservés » (`GET /v1/seller/stock/summary`) and « Alerte stock bas à » (`PUT /v1/seller/listings/{id}/stock-threshold`). */
export type StockState = components['schemas']['StockState'];
export type StockSummary = components['schemas']['StockSummaryDto'];
export type StockThresholdResult = components['schemas']['StockThresholdResultDto'];
/** Story 07-03: how the seller's shop hands its books over (`/v1/seller/delivery`), and the book page's line. */
export type SellerDelivery = components['schemas']['SellerDeliveryDto'];
export type DeliveryZone = components['schemas']['DeliveryZoneDto'];
export type PickupDay = components['schemas']['PickupDayDto'];
export type OrdersPause = components['schemas']['OrdersPauseDto'];
export type OfferHandover = components['schemas']['OfferHandoverDto'];
export type HandoverZone = components['schemas']['HandoverZoneDto'];
/** « Vos colis » (story 07-06): the shop's paid orders by lane, one row, the lanes' counts. */
export type SellerOrders = components['schemas']['SellerOrdersDto'];
export type SellerOrderRow = components['schemas']['SellerOrderRowDto'];
export type SellerParcel = components['schemas']['SellerParcelDto'];
export type SellerParcelItem = components['schemas']['SellerParcelItemDto'];
export type SellerOrderCounts = components['schemas']['SellerOrderCountsDto'];
/** The studio's draft (story 15-06): a copy being written, new or changed, saved as typed. */
export type ListingDraft = components['schemas']['DraftDto'];
/** The request a studio draft answers (story 11-09 review). */
export type DraftRequest = components['schemas']['DraftRequestDto'];
export type DraftSummary = components['schemas']['DraftSummaryDto'];
export type DraftMissingCode = components['schemas']['DraftMissingCode'];
export type DraftFieldError = components['schemas']['DraftFieldErrorDto'];
export type SaveDraft = components['schemas']['SaveDraftDto'];
/** Story 10-03: « Toutes les boutiques » of the guichet, and the owner's suspension. */
export type AdminShop = components['schemas']['AdminShopDto'];
export type AdminShopList = components['schemas']['AdminShopListDto'];
export type ShopStanding = components['schemas']['ShopStandingDto'];
export type SellerSuspension = components['schemas']['SellerSuspensionDto'];
/** Story 10-04: the guichet's « Catalogue », the owner's removal of a copy, and why its seller reads. */
export type AdminListing = components['schemas']['AdminListingDto'];
export type AdminListingList = components['schemas']['AdminListingListDto'];
/** « Signalement » rows of « À traiter » (story 10-05): one per reported copy. */
export type ReportedCopyList = components['schemas']['ReportedCopyListDto'];
export type ReportedCopy = components['schemas']['ReportedCopyDto'];
export type ListingReportReason = components['schemas']['ListingReportReason'];
export type ListingRemoval = components['schemas']['ListingRemovalDto'];
/** The owner's « Journal » (story 10-02). */
export type JournalLine = components['schemas']['JournalLineDto'];
export type JournalPage = components['schemas']['JournalPageDto'];
export type JournalKind = components['schemas']['JournalKind'];
/** An order as the owner reads it to confirm its handover by hand (story 09-03): never the code nor the reader's contact. */
export type OwnerOrder = components['schemas']['OwnerOrderDto'];
// Story 09-05: « Litiges » of the guichet.
export type OwnerDisputeList = components['schemas']['OwnerDisputeListDto'];
export type OwnerDisputeRow = components['schemas']['OwnerDisputeRowDto'];
export type OwnerDispute = components['schemas']['OwnerDisputeDto'];
export type MyRequest = components['schemas']['MyRequestDto'];
export type RequestAnswer = components['schemas']['RequestAnswerDto'];
/** A request the reader supports, with the copies shops put on sale for it (story 11-09 review). */
export type SupportedRequest = components['schemas']['SupportedRequestDto'];
export type SellerRequest = components['schemas']['SellerRequestDto'];
export type SellerRequests = components['schemas']['SellerRequestsDto'];
export type SellerRequestCounts = components['schemas']['SellerRequestCountsDto'];
export type AnswerAvailability = components['schemas']['AnswerAvailability'];
export type PublicRequest = components['schemas']['PublicRequestDto'];
export type PublicRequests = components['schemas']['PublicRequestsDto'];
export type RequestFound = components['schemas']['RequestFoundDto'];
export type RequestCondition = components['schemas']['RequestCondition'];
export type RequestSupport = components['schemas']['RequestSupportDto'];

/** Story 08-01: where the reader's payment of an order stands. */
export type Payment = components['schemas']['PaymentDto'];
// Story 08-05: a shop's payout number, and the admin's numbers to decide.
export type PayoutNumberView = components['schemas']['PayoutNumberViewDto'];
export type PendingPayoutNumber = components['schemas']['PendingPayoutNumberDto'];
export type OwnerPayoutNumber = components['schemas']['OwnerPayoutNumberDto'];
export type PayablePayoutNumber = components['schemas']['PayablePayoutNumberDto'];
// Story 08-06: what leaves next for the seller's shop.
export type NextPayoutView = components['schemas']['NextPayoutDto'];
/** « Ma fiabilité » and « Fiabilité de la boutique » (story 18-01): the caller's own facts. */
export type ReliabilityView = components['schemas']['ReliabilityDto'];
export type ReliabilityFaultView = components['schemas']['ReliabilityFaultDto'];
