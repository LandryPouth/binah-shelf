# Plan — Story 11-05

## Implementation Context

Likely files:
- a migration (answer condition, availability, `bookId`; the shop's last visit of the requests) and its rollback file;
- `apps/api/src/requests/{seller-requests.controller,seller-requests.service,suggested-price}.ts`;
- `apps/api/src/listings/public/index.ts` (export « did this shop ever list this book »);
- `apps/api/test/seller-requests.e2e-spec.ts`;
- `apps/web/app/(seller)/seller/requests/page.tsx`, `apps/web/components/seller-requests/*`, the add-book form's prefill (`apps/web/app/(seller)/seller/books/new/*`, search params only);
- `apps/web/components/shell/seller-navigation.tsx` (« Demandes » count);
- the table-of-contents photo (owner decision 5): `ListingPhoto` gains `kind` (`PHOTO | TABLE_OF_CONTENTS`, default `PHOTO`) in the same migration; `apps/api/src/listings/*` (create and publish accept one optional table-of-contents photo, written by `listings` only); the add-book form's photo step; the book page's photo order;
- `apps/web/messages/fr.json` and `en.json` (`sellerRequests`, the form's table-of-contents label);
- regenerated OpenAPI files.

Search anchors: `ownApprovedShop`, `othersPriceRange`, `my-listings.service.ts`, `seller-navigation.tsx`, `/seller/books/new`.

Execution mode: `STANDARD` (shop-scoped reads and writes on 11-01's module; the gate is `ownApprovedShop`, already proven). Scout pre-step: `no`.

Avoid: `apps/api/src/requests/reader-*`, `/requests` (11-04 runs in parallel); the add-book form's existing validation (the cover photo stays required; the table-of-contents photo is the only addition).

Validation focus:
- city scoping and roles;
- the accepted-condition rule;
- the green dot never reveals another shop's history;
- P4 untouched.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decision 1: « Je l'ai » is an offer; the copy goes on sale through the add-book form, photo required (P4).
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decision 5 (addition): the add-book form asks for a photo of the table of contents, optional (« si possible »). Labels: « Table des matières (si possible) » / « Table of contents (if possible) », with the hint « Aide les lecteurs à savoir ce que contient le livre. » / « Helps readers see what the book covers. ». It is stored as one more photo of the copy, marked as the table of contents, and shown last on the book page's photos.
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **Owner decision 1** (recommended answer): an answer is an offer; putting the copy on sale goes through the normal form with its photo.
- **The suggested price is a hint**, the shop's field is free. Median of in-stock offers, else the budget.
- **« Mettre en vente » targets `/seller/books/new`** (run 14/12): story 15-06's studio is not on `develop`. The link carries `?title=&author=&price=&condition=` (the linked book's title and author when the request has one, else what the reader typed); the page reads each value only when the form takes it. The photo stays required (P4).
- **The answer names its book by `bookSlug`**, not `bookId` as the spec says: the web picks it from the shared `/v1/search/suggest` (as 11-04's form does), which gives slugs. The API stores `RequestAnswer.bookId` and links an unlinked request in the same transaction; an unknown slug is 400 `BOOK_NOT_FOUND`.
- **Rule order of « Je l'ai »**: 404 (not visible to the shop) first, then 422 `CONDITION_NOT_ACCEPTED`, then the book. `NEW_ONLY` takes `NEW`; `USED` takes anything but `NEW`; `ANY` everything (`conditionFits`, 11-04's rule). The web offers Neuf / Très bon état / Bon état, filtered the same way (board).
- **« Signaler » writes the journal**: one `REQUEST_REPORTED` audit line per shop and request (a second tap adds nothing), kind `moderation`; it never hides the request. The owner reads it in the journal (solo admin, no queue). `requests` writes it through `audit/public`, added to the `requests-boundaries` rule of `.dependency-cruiser.cjs` (the journal's public seam, as the other modules use it).
- **The last visit is `RequestVisit`**, a table of `requests` (Store belongs to `shops`): any read of the list is the visit. The navigation count is the visible requests created since, the ones the shop answered left out; no visit yet: all of them.
- **« Mes réponses » lists open requests only**: an answered request that turned found or expired leaves the board, as on the other tabs.
- **The suggested price reads the offers of every city** (`inStockOffersOf`): a book is priced the same across the country, and a city with no copy still gets a hint.
- **Answers of 11-01 have no condition nor availability** (nullable columns, CHECK both or neither): the reader's line falls back to « Trouvé chez … », the WhatsApp message says « — ».
- **The message's parameters are `[shop, price, title, condition, availability]`**: 11-01's three first, two appended, so the template keeps its first three slots.
- **The table-of-contents photo** is `tableOfContentsUploadId` on create, one of the 6 pictures (`checkPictures`), stored as `ListingPhoto.kind = TABLE_OF_CONTENTS` (at most one per copy, partial unique index), always last. It never counts as the photo a public copy needs. The edit path keeps or drops it but cannot add one (no edit form slot: the add-book form only, as the decision says). The book page sends it as the offer's `tableOfContentsUrl`, apart from `photos` (their « cover kept » meaning stays), and shows it last, named « Table des matières de … ».
- **After 15-06 landed (merge of develop, 14/12)**: the add-book form is gone; `/seller/books/new` starts a studio draft. « Mettre en vente » keeps its link: the page parses `putOnSalePrefill` and, on a draft nothing was typed in (revision 1), saves the book, price and condition into it from the server with the visitor's cookies (`prefillDraft`, `PATCH /v1/seller/drafts/{id}`), then redirects to the studio. The photo stays required (P4). The table of contents moved into the draft: `ListingDraft.tableOfContentsUploadId` (added by this story's migration), the upload also held last in `photoUploadIds` so the photo cleanup and the publish's `held` keep it; the API answers it as `tableOfContents`, apart from `photos`. Refused with 400 `VALIDATION_FAILED` on `tableOfContentsUploadId`: one that is also a photo (`notAmongPhotos`), a new one on a change draft (`newCopyOnly`, decision 5 keeps it to the add-book path). The studio shows the slot on the photo step for a new copy, and for a change that has one (to remove it).
- **No seeded requests**: a request needs a reader account and the seed writes none (accounts are never created by the run). The browser check posts its requests with an existing reader test account in its own database copy.

- **Review round 1 (14/12)**: the table of contents is never the main photo by default (`mainPhotoUrl` skips it as the fallback, on publish and edit); the seller may still pick it. « Signaler » has its own per-account bucket `perUserRequestReport` (10 a minute, `REQUEST_REPORT_ACCOUNT_LIMIT`), never the answers'. The report's « one line per shop and request » goes through `AuditService.recordOnce` (audit/public), and the list says `reportedByMe` (`AuditService.recordedBy`), so « Signalée » survives a reload; a confirmation asks first. The « Demandes » badge shows 0 on the page and after leaving it until the layout reads a new count (a soft navigation does not render the layout again): no `router.refresh()`, which would read the list twice per visit. The « Disponible » select says the board's words (`availabilityOptions`); the reader's line and WhatsApp share the short words (`availabilities` = `ANSWER_WORDS`).

## Test Plan

- TDD: e2e for tabs, green dot, condition rule, link to book, roles and city.
- Web Vitest: rows, inline form, « Mes réponses », the navigation count.
- Browser: `cdt` at 390 and 1440 px with an existing shop test account.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | green dot | `apps/api/test/seller-requests.e2e-spec.ts::mine-shelves lists books the shop had` |
| 2 | accepted condition | `apps/api/test/seller-requests.e2e-spec.ts::condition must be accepted`; `apps/web/__tests__/seller-requests.test.tsx::the reader sees the shop, the condition, the price, when, and over the budget` |
| 3 | link to book | `apps/api/test/seller-requests.e2e-spec.ts::answer links an unlinked request` |
| 4 | put on sale | `apps/web/__tests__/seller-requests.test.tsx::put on sale prefills the form` |
| 5 | table-of-contents photo | `apps/api/test/seller-requests.e2e-spec.ts::table of contents photo is optional and marked`; `apps/web/__tests__/seller-requests.test.tsx::add-book form offers table of contents photo` |
| 6 | roles and city | `apps/api/test/seller-requests.e2e-spec.ts::roles and other city` |
| 7 | boards | `apps/web/__tests__/seller-requests.test.tsx::tabs and inline answer`; `cdt` at 390 and 1440 px |
| 8 | no 7th picture | `apps/api/test/seller-requests.e2e-spec.ts::no 7th picture` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction. It drops the added columns, and deletes the migration's `_prisma_migrations` row. Answers keep their price.

## Review findings

### Round 1 — PASS (fresh reviewer, all angles) — 0 P1
- [x] P2 apps/api/src/listings/seller-listings.service.ts:124-142 + listing-photos.ts:65-66 + my-listings.service.ts setPhotos — the table-of-contents photo becomes `Listing.photoUrl` when no other own photo exists (kept edition cover + TOC only, or an edit that removes the last ordinary photo) — fix: compute the main photo from the non-TOC photos only, on publish and edit; e2e « kept cover + TOC only → photoUrl null, card shows the cover »
- [x] P2 apps/web/messages/{fr,en}.json sellerRequests.availabilities — the select labels drift from spec/board (« En rayon, tout de suite » / « Sur commande, sous 7 jours » / « Sur commande, sous 15 jours ») and from `request-rules.ts` ANSWER_WORDS — fix: separate form labels (board wording) and short reader-line words, aligned with ANSWER_WORDS, fr and en
- [~] P2 criterion 7 — boards at 390 and 1440 px unproven (curl only) — fix: `cdt` pass at both widths (seller page, inline form, tabs ScrollArea, green dot, TOC upload, reader « Mes demandes » line) recorded in Result; if Chrome stays unreachable, say so in Result and keep the line « owed » — one more `cdt` try on 14/12 timed out (Chrome on 9222 unreachable from WSL): the browser pass stays owed, written in Result and in the run note « Au retour »
- [x] P3 seller-requests.controller.ts report — « Signaler » uses the answer budget (`perUserRequestAnswer`) — fix: own limit, or record the choice in Decisions
- [x] P3 seller-requests.service.ts:202 — reads `auditEntry` directly to dedupe reports — fix: an « already recorded? » helper in `audit/public`, or record the exception in Decisions
- [x] P3 request-writes.spec.ts — boundary guard misses `requestVisit`/`RequestVisit` — fix: add it
- [x] P3 seller layout — « Demandes · N » stays stale after soft navigation — fix: `router.refresh()` after the page marks the visit, or say why not
- [x] P3 « Signaler » forgets its reported state after reload, no confirmation — fix: return `reported` per request in the list, or record as accepted cosmetic
- [x] P3 web test « put on sale prefills the form » — never asserts the price value nor `prefillOf` drops bad condition/price — fix: assert them

### Merge review (0050f791 + eefca070, studio re-implementation) — PASS — 0 P1
- [x] P2 apps/api/prisma/migrations/20261214170000_seller_requests/migration.sql:22 — ADD COLUMN tableOfContentsUploadId added to a migration already applied before the merge: DBs that applied the old 170000 never get the column (checksum drift too) — fix: move it into a new migration `20261214170100_listing_draft_table_of_contents` with its own rollback; restore 170000 and its rollback to their pre-merge content — done: `20261214170100_listing_draft_table_of_contents` (idempotent) + its rollback (run before 170000's); 170000 and its rollback restored to e1a9d36e; proven on a fresh private DB (binah_s1105_test)
- [x] P3 drafts.service.ts:226-231 + my-listings.service.ts:427 — a change draft can list the copy's own table of contents among its photos (counted as required photo), publish then re-flags it and may fail PHOTO_REQUIRED — fix: in `save`, refuse a change draft putting the copy's own TOC among its photos (`notAmongPhotos`) — done: `save` refuses a change whose photos hold the copy's own table of contents (`ownTableOfContentsAmong`); e2e « studio draft keeps table of contents »
- [x] P3 table-of-contents-photo.tsx remove() — discards before the null save lands; a DISCARDED TOC still held by the draft is hidden but blocks publish (PHOTO_NOT_AVAILABLE) — fix: drop a non-READY TOC in contentOf/toDto, or send the null save before discarding — done server-side: `liveContent` drops a table of contents whose upload is no longer READY (read, save, publish, and the list); e2e « a thrown-away table of contents neither counts nor blocks publishing »
- [x] P3 apps/web/app/[locale]/(seller)/seller/books/new/page.tsx:34-40 — prefill page untested (only prefillDraft against a mocked PATCH) — fix: page test with search params asserting the PATCH and the studio redirect — done: apps/web/__tests__/seller-book-new-prefill.test.tsx (POST draft → PATCH with book/price/condition → studio redirect; no title → no save)
- [x] P3 seller-requests.e2e-spec.ts — no e2e for another shop's upload / an upload held by another draft as TOC — fix: two asserts expecting 400 PHOTO_NOT_AVAILABLE — done: e2e « studio table of contents: another shop’s or another draft’s upload refused »
