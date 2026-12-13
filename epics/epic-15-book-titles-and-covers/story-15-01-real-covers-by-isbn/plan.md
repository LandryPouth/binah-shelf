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
    - `listings/covers/` (moved from `catalog/covers/` in review round 1): port, Open Library adapter, fake, budget, service;
    - `listings/seller-editions.controller.ts`: `GET cover`;
    - the existing publish check in `listings` (`listing-photos.ts` `photoRequired`, its three callers), relaxed for a kept `FOUND` cover;
    - the picture rule next to `copyDetails`;
    - the admin's « Retirer cette couverture » on the book page, an admin-only route with an audit;
    - `.env.example` and the config schema: `OPEN_LIBRARY_CONTACT=contact@example.org`;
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

- **Implementation decisions (run of 13/12, owner absent):**
  - **Covers live in their own table `EditionCover`, keyed by the ISBN-13, not in `BookEdition` columns** (deviation from the context above). A seller types an ISBN before its edition exists (a new book is created only when the copy is sent), and the server must hold the answer so the publish check reads it, not the browser. `BookEdition.isbn` is unique and stored as 13 digits (CHECK `BookEdition_isbn_13`), so an edition reads its cover with one join. CHECKs: ISBN-13 shape, `FOUND` complete (URL, public id, size), URL of the Cloudinary shape, source id digits. The copy keeps `Listing.useEditionCover`. Rollback in `prisma/rollbacks/20261213120000_edition_cover.down.sql`, tested.
  - **The redirect is checked, not followed blindly.** Open Library answers `302` to `archive.org/download/olcovers…/<coverId>-L.jpg` (checked once with one request on 13/12). The adapter asks with `redirect: manual`, accepts only an `https` target on `covers.openlibrary.org`, `archive.org` or `*.archive.org` ending in `<digits>-L.jpg`, takes the cover id from that path, then reads the image (type JPEG/PNG/WebP read from its bytes, 1 KB to 5 MB, 250×400 at least) before Cloudinary copies it from the same URL. 404/403: no cover; anything else or 8 s: unavailable (`UNKNOWN`).
  - **Cloudinary's own report is checked again** after the copy (`uploadImage`: a signed multipart upload of the bytes the source already read and checked, never a URL for Cloudinary to fetch again — review round 1): too small, it is destroyed and the answer is `NONE`; Cloudinary down: `UNKNOWN`, nothing kept.
  - **`NONE` is kept 30 days, `FOUND` and `REMOVED` for ever**; a raw upsert never overwrites `REMOVED`. The budget (15 a minute, sliding window — review round 1: 75 per 5 min, under Open Library's 100 per IP with room for a second process) is per process, and each seller has 10 lookups a minute (`perUserCoverLookup`); past it, `UNKNOWN` and nothing is asked.
  - **Without `OPEN_LIBRARY_CONTACT`, `NONE`** with nothing stored and nothing sent (a warning at start-up). Both vitest configs blank it, and the adapter has no network under `NODE_ENV=test`: no test reaches Open Library.
  - **Covers live in `listings/covers/` (review round 1, P2-3: the gate kept whole)**: their own Nest module, imported by `ListingsModule`, the one module that talks to Cloudinary; they read `isbn13Of` through `catalog/public`. The `src` exemption of `images-via-listings-only` is reverted (only the covers e2e, which swaps the Cloudinary client for a fake, is exempted, as `listing-photos` is), pinned by two `lint-deps` tests and a `docs/DOGFOODING.md` row. The test seams (`CoverSource`, `CoverBudget`, `COVER_BUDGET`) are exported from `listings/public`.
  - **Open Library's rate limit is never « no cover »** (review round 1): a 403 or 429 from covers.openlibrary.org is `UNKNOWN`, nothing stored; a 403/404 from the archive stays `NONE`. Each redirect is followed by hand (3 hops at most), each checked (https, archive.org host, port 443) before it is asked; the body is read as a stream and dropped past 5 MB. One 8 s deadline covers the lookup and the copy to Cloudinary: what is left goes to the upload; none left, `UNKNOWN`.
  - **The takedown never reports a false success** (review round 1): Cloudinary destroy first; it fails, 503 `SERVICE_UNAVAILABLE`, nothing changes, the admin tries again. The journal's `before` names the Cloudinary asset (`publicId`). A copy landing between the destroy and the lock is destroyed after the commit (best effort, logged).
  - **Orders after a takedown** (review round 1, P3): an order keeps its snapshot untouched (only `orders` writes `OrderItem`, epic 07's boundary); the order pages (detail, « Mes commandes », the seller's parcel) read the snapshot's pictures through `removedCovers` (`listings/public`) and draw the generated cover for an edition cover taken down since, instead of a destroyed image. `Assumption (owner absent)`.
  - **A copy says whether its picture is the kept cover** (review round 1, P2-4): `SearchItemDto.photoIsCover` (every copy list: search copies, home, shop, shelf, cart) and `OfferDto.coverIncluded` (the last of `photos` is the cover). The web then hides « Photo de l'exemplaire » / « Photo » and names the picture « Couverture de « titre » »; the book page's note says the cover shows the book, not the copy.
  - **Never stuck past 6 pictures** (review round 1, P3): a copy that reached 7 (6 photos, its kept cover found later) is refused only when its pictures grow; publishing adds none.
  - **« Réessayer »** on a cover not known now (`UNKNOWN`) in the form asks again (review round 1, P3).
  - **The admin route lives in `listings`** (`DELETE /v1/admin/editions/:id/cover`): `admin` may not import `catalog` (dependency-cruiser). 404 `EDITION_NOT_FOUND` for an unknown edition or one without ISBN.
  - **Picture rules in SQL, one place (`in-stock-copies.ts`)**: `COPY_PICTURE` (a copy's main photo, else its edition's FOUND cover when kept) is read by `copyDetails`, `inStockCopyDetails`, `copiesWithStock`, `bookOffers` and `copyFacts` (cart, order snapshot, parcel); `editionCovers` + `cardPicture` give the card rule to `bookCards` and the three search paths. The no-word paths, read from the stock summary, read the page's counted copies again (`countedCopiesOf`, the condition and city filters on the copy and its shop) for their editions: the summaries keep no cover, so nothing to refresh.
  - **A card says whether its picture is the edition's cover** (`BookCardDto.photoIsCover`, found in the browser check): the card's « Photo de l'exemplaire » tag and « Photo » chip are for a copy's photo, so a card showing the cover hides them. Nothing new on the card; a false label removed.
  - **The seller's preview** names the kept cover « Couverture de l'édition » and drops its « Photo de l'exemplaire » tag when no photo leads (browser check).
  - **The book page** answers `picture` (the card rule over its offers) and `coverCredit` (`editionId`, `https://openlibrary.org/isbn/<isbn>`) when the picture is an edition cover; each offer's photos are its own, then its kept cover.
  - **Form**: the cover is asked once the ISBN typed is valid (an ISBN-10 is sent as its ISBN-13), once per ISBN; the box shows only for `FOUND`. The edit view sends the box when a cover is known, else the copy's saved choice.

## Test Plan

- Unit tests:
  - the adapter's checks (status, size, body, type, timeout) on a fake HTTP;
  - the budget, where past 15 a minute the answer is `UNKNOWN`;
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
| 1 | found, stored, cached | `apps/api/test/edition-covers.e2e-spec.ts::criterion 1: a cover found is FOUND with its Cloudinary URL, kept with its provenance and size, and never looked up again`; `apps/api/src/listings/covers/open-library-covers.spec.ts::finds a 600×900 JPEG: its archive URL, Open Library cover id and size, asked with the identified User-Agent` |
| 2 | refused images, timeout, 30-day retry | `apps/api/test/edition-covers.e2e-spec.ts::criterion 2: no cover, or one Cloudinary finds too small, is NONE, nothing kept at Cloudinary, not looked up again for 30 days; a timeout is UNKNOWN and kept nowhere`; `apps/api/src/listings/covers/open-library-covers.spec.ts::answers null for no cover: 404, a file the archive refuses or lacks, a small image, a short body, another type`; `apps/api/src/listings/covers/open-library-covers.spec.ts::is unavailable, not « no cover », on a timeout, a network error or a server error`; `apps/api/src/listings/covers/cover-budget.spec.ts::allows 15 lookups a minute for the process, then refuses until the oldest is a minute old` |
| 3 | invalid ISBN, contact unset | `apps/api/test/edition-covers.e2e-spec.ts::criterion 3: an invalid ISBN or an ISBN-10 is 400 and nothing is asked; without a contact NONE and nothing asked; a seller of an approved shop only`; `apps/api/src/listings/covers/open-library-covers.spec.ts::sends nothing for an ISBN that is not a valid ISBN-13, nor without a contact`; `apps/api/src/listings/covers/covers.config.spec.ts::is configured with a contact, not without` |
| 4 | publish rule | `apps/api/test/edition-covers.e2e-spec.ts::criterion 4: published without a photo only with a FOUND cover kept; create, edit and publish again; the takedown leaves it published`; `apps/web/__tests__/listing-photos.test.tsx::a cover found: the box, checked; published with no photo, the cover kept; unchecked: « Ajoutez au moins une photo »` |
| 5 | card picture everywhere | `apps/api/test/edition-covers.e2e-spec.ts::criterion 5: a card shows the edition cover first (another edition’s if the cheapest has none), else the cheapest copy’s photo, else none: search, no-word search, live search, home` |
| 6 | cover counts in the 6 photos | `apps/api/test/edition-covers.e2e-spec.ts::criterion 6: between 1 and 6 pictures, the kept cover counting as one`; `apps/api/src/listings/listing-pictures.spec.ts::allows 6 in all: 6 photos, or 5 photos and the cover; refuses 6 photos and the cover`; `apps/web/__tests__/listing-photos.test.tsx::the cover kept: 5 photos at most, « Ajouter une photo » disabled at the limit and said` |
| 7 | book page, attribution | `apps/api/test/edition-covers.e2e-spec.ts::criterion 7: the book page shows each offer’s photos then its kept cover, and the cover in its header and Open Graph image, credited to Open Library`; `apps/web/__tests__/book-page.test.tsx::the header shows the cover, credited « Couverture : Open Library » to openlibrary.org; the offers keep their own photos first`; `apps/web/__tests__/seo-metadata.test.ts::the edition's cover, when the page shows one, is the Open Graph image (story 15-01)` |
| 8 | admin removal | `apps/api/test/edition-covers.e2e-spec.ts::criterion 8: the admin removes a cover: REMOVED, its copy destroyed, never looked up again, journaled with the admin`; `apps/api/test/edition-covers.e2e-spec.ts::criterion 5: a card shows the edition cover first (another edition’s if the cheapest has none), else the cheapest copy’s photo, else none: search, no-word search, live search, home` (the card falls back on the photo); `apps/web/__tests__/book-page.test.tsx::an admin removes it after confirming: DELETE /v1/admin/editions/{id}/cover` |
| 9 | browser check | see `tasks.md` Result |

## Review findings

### Round 1 — PASS (lookup safety, abuse, rules, spec; 0 P1)
- [x] P2 open-library-covers.ts:44 + edition-covers.service.ts:71-73 — an Open Library 403 (rate limit, 100/5 min/IP) is stored as NONE for 30 days — fix: 403 from covers.openlibrary.org → CoverSourceUnavailable (UNKNOWN, nothing stored); 403/404 from archive.org stay NONE; budget lowered to ~15/min and the multi-process risk noted in docs/product/data-sources.md
- [x] P2 seller-editions.controller.ts (~l.39) — no per-account limit on GET /v1/seller/editions/cover (one seller drains the global budget, fills EditionCover and Cloudinary) — fix: `perUserCoverLookup` (~10/min) in common/throttler/per-user-limits.ts + @PerUserLimit on the route + e2e
- [x] P2 .dependency-cruiser.cjs:233 — `images-via-listings-only` exempted for catalog/covers after a red verify, without a DOGFOODING row (RULES.md:145) — fix (gate kept whole, preferred): lookup in catalog/covers, Cloudinary copy and destroy behind listings, exemption reverted; otherwise DOGFOODING row + lint-deps test "catalog outside covers → common/images fails"
- [x] P2 listing-card.tsx:91-97, offer-row.tsx:80, copy-photos.tsx:53,81, offers.photosNote — the false « Photo de l'exemplaire » label stays on a kept edition cover — fix: carry photoIsCover / isCover in the DTOs (search copy item, ListingCopyDto, book-page offer), hide the tag, alt « Couverture de « titre » »
- [x] P2 edition-covers.service.ts:140-165 — the takedown answers 204 even when Cloudinary destroy fails, and loses publicId — fix: publicId in the audit `before` and the log; 503 + destroy kept to retry rather than a false success
- [x] P3 open-library-covers.ts:51 — redirect: 'follow' blind — fix: follow by hand, check each hop; upload the bytes already read rather than having Cloudinary re-download the URL
- [x] P3 open-library-covers.ts:73-81 — arrayBuffer() with no streaming cap — fix: read the stream, stop at 5 MB
- [x] P3 8 s timeout not end to end (+10 s Cloudinary) — fix: one shared deadline
- [x] P3 copy stuck at 7 pictures (useEditionCover + 6 photos, cover found later) — fix: count the cover only when it is FOUND at write time and only when the total grows, or store useEditionCover only when FOUND
- [x] P3 cover-credit.tsx:45 + credit link — tap targets ~20/17 px — fix: ~24 px (py-1)
- [x] P3 edition-cover.tsx — UNKNOWN never retried in the form — fix: a « Réessayer » button
- [x] P3 orders after a takedown: destroyed Cloudinary URL in order history — fix: fall back to the generated cover when the URL is a removed cover (or note it as a deliberate compromise)
- [x] P3 OPEN_LIBRARY_CONTACT: the owner's email in apps/api/.env.example — fix: generic placeholder in .env.example; the real address only in the untracked .env (the spec can keep naming the variable without the address)
