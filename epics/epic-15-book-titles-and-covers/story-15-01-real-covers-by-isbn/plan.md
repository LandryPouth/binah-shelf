# Plan — Story 15-01

## Implementation Context

- Execution mode: `STANDARD` (server-side fetch to a fixed host, a publish rule, a migration). TDD for the cover checks, the budget, the publish rule and the card's picture rule.
- Where the picture is chosen today, to change:
  - `apps/api/src/catalog/book-cards.ts:40-47`, the CTE `cover`, cheapest then oldest then by id, then `copyDetails`;
  - `apps/api/src/catalog/search.service.ts:279-300` (search), `:551` (`page_summaries`) and `:579-585` (`BookOfferSummary`, cheapest);
  - `BookStockSummary.coverListingId` and `BookOfferSummary.coverListingId` in `schema.prisma` (« the cheapest »).
  - Web: `apps/web/components/catalog/book-card.tsx:42`, `listing-card.tsx`, `stores/storefront.tsx`, `cart/cart-line.tsx`, `cart/order-view.tsx`, `orders/orders-list.tsx`, `seller/parcel/parcel-view.tsx`. They all render `BookCover` from `@binah/ui` with an optional photo.
- Targets:
  - **Migration `book_edition_cover`:**
    - `BookEdition` gets `coverUrl`, `coverSource`, `coverSourceId`, `coverWidth`, `coverHeight`, `coverCheckedAt`, `coverStatus`, with an enum and a CHECK that `FOUND` has a URL and a size;
    - `Listing` gets `useEditionCover boolean default false`;
    - rollback file and its test, as the other migrations do.
  - **API:**
    - `catalog/covers/`: port, Open Library adapter, fake, budget, service;
    - `listings/seller-editions.controller.ts`: `GET cover`;
    - the existing publish check in `listings` (`listing-photos.ts` `photoRequired`, its three callers), relaxed for a kept `FOUND` cover;
    - the picture rule next to `copyDetails`;
    - the admin's « Retirer cette couverture » on the book page, an admin-only route with an audit;
    - `.env.example` and the config schema: `OPEN_LIBRARY_CONTACT=landryp.dev@gmail.com`;
    - the photo limit in `seller-listings.dto.ts` / `my-listings`: a kept cover counts in `PHOTOS_MAX`.
  - **Web:**
    - `components/seller/listing-form.tsx` / `book-fields.tsx`;
    - `book-card.tsx` (the DTO already gives one `photoUrl`);
    - the book page header, attribution and Open Graph;
    - each offer's image;
    - messages `cover.*` fr/en.
  - **Docs:** `docs/product/business-rules.md` (P4), new `docs/product/data-sources.md`.

## Decisions

- **The card's picture is chosen at query time from `BookEdition`, not stored in the summaries.** The summaries keep the cheapest copy, which stays the fallback and the « dès » price. A cover found later then shows without touching the triggers.
- **One function for the rule**, used by `bookCards` and the three cover CTEs: no second copy of the order.
- **The seller's choice lives on the copy** (`useEditionCover`), not on the edition. Two shops can sell one edition, one with photos and one with the cover.
- **Lookup in the request, with an 8 s ceiling**, rather than a background job.
  - The seller needs the answer in the form.
  - A cache on the edition and the process budget keep Open Library's limits.
  - A backfill of old editions is a later idea.
- **Cloudinary upload by remote URL**: Cloudinary fetches the image itself, and the API never streams it. The size check uses Cloudinary's answer (`width`, `height`, `bytes`, `format`). If it is too small, the upload is destroyed and the status becomes `NONE`.
- **No ISBN-10 lookup**: the owner's rule is exact ISBN-13. A valid ISBN-10 is refused with 400, as asked.
- **Between 1 and 6 pictures in all, the kept cover counting as one** (owner, 13/12): one check, both bounds, on `photoUploadIds.length + (useEditionCover && cover FOUND ? 1 : 0)`, in the DTO's service check, not in the decorator alone.
- **No « Photo de l'édition » label** (owner, 13/12): the seller vouches for the copy's condition.
- **Admin work kept to one rare action**: removing a cover on a publisher's request, from the book page. The owner runs the platform alone.

## Test Plan

- Unit tests:
  - the adapter's checks (status, size, body, type, timeout) on a fake HTTP;
  - the budget, where past 20 a minute the answer is `UNKNOWN`;
  - the ISBN-13 check digit;
  - the picture rule, in SQL via the e2e.
- API e2e:
  - the cover route (found, none, timeout, invalid, contact unset, cache);
  - the publish rule (with or without photo, with or without cover, box kept or not);
  - the card picture in search, no-word search, suggest and home;
  - the book page DTO;
  - the admin removal and its audit row.
- Web Vitest: the form's three states, the card, the offer image order, the attribution, fr and en.
- Browser check (cdt, `binah-heavy binah-serve`, 390 and 1440 px).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | found, stored, cached | |
| 2 | refused images, timeout, 30-day retry | |
| 3 | invalid ISBN, contact unset | |
| 4 | publish rule | |
| 5 | card picture everywhere | |
| 6 | cover counts in the 6 photos | |
| 7 | book page, attribution | |
| 8 | admin removal | |
| 9 | browser check | |
