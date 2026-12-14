# Plan — Story 10-04

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`ListingStatus.REMOVED`) and its rollback file;
- `apps/api/src/listings/{listing-status,listing-moderation.service,seller-listings.service,my-listings.service,photo-uploads.service}.ts` + specs, `apps/api/src/listings/public/index.ts`;
- `apps/api/src/inventory/stock-movements.service.ts` (the refusal on a removed copy goes through `listings`' rule, not a new inventory read: check with the scout of 10-03's list);
- `apps/api/src/moderation/{admin-listings.controller,admin-listings.dto}.ts`, `moderation.module.ts`;
- `packages/shared/src/listings.ts` (`REMOVED` word), `packages/shared/src/audit.ts`;
- `apps/api/test/listing-removal.e2e-spec.ts`;
- `apps/web/app/(admin)/admin/catalogue/page.tsx`, `apps/web/components/admin/catalogue/*`, `apps/web/components/admin/admin-nav-links.tsx` (one tab), `apps/web/components/seller/{my-books,book-row}.tsx`, `apps/web/lib/admin-listings.ts`, `apps/web/messages/fr.json` (`moderation.listings`, `adminDesk.catalogue`);
- `apps/web/__tests__/admin-catalogue.test.tsx`, `apps/web/__tests__/my-books-removed.test.tsx`;
- regenerated OpenAPI files.

Search anchors: `SHOWN_STATUSES`, `shownStatus`, `WITHDRAWN`, `in-stock-copies.ts`, `book-stock-summary.ts`, `listing-writes.spec.ts`, `admin-no-catalog-listings`.

Execution mode: `STRICT` (authorization over other users' copies, a migration on a status read by catalog, listings and inventory). Scout pre-step: `no` (10-03's scout lists the shared predicates; this story lists the `ListingStatus` readers in its first task).

Avoid:
- `apps/web/app/(reader)/books/**` and `apps/web/components/catalog/*` (epic 07);
- `apps/api/src/{cart,orders}/**`;
- `StockHolds` (no change to its contract).

Validation focus:
- a removed copy is absent from every public read;
- its seller cannot bring it back;
- holds and stock unchanged;
- only an admin acts.

## Technical Notes

- The previous status is read back from the last `LISTING_REMOVED` line (`before.status`) inside the restore's transaction, through `audit/public` `history`. `listings` may depend on `audit/public` (allowed, like `shops`).
- Catalog search for moderation goes through `catalog/public` (title, author). The rule `admin-no-catalog-listings` stays: the routes live in `moderation`, not `admin`.

## Decisions

- Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 6 confirmed: a withdrawn copy can be neither republished nor edited by its seller; only the owner restores it.

- **`REMOVED` is a status, not a flag**: every reader of `ListingStatus` already branches on it, and the seller's « Mes livres » vocabulary gains one word.
- **Stock is never touched by moderation**: holds and orders in flight finish as they are. A removed copy simply stops being offered.
- **Intended OpenAPI change (implementation, 14/12)**: `ListingStatus` gains `REMOVED` in every seller listing answer; the web app is updated in the same change (« Mes livres » reads `state`, which gains `REMOVED`).
- **Rollback rebuilds the enum (implementation, 14/12)**: PostgreSQL cannot drop a value; the rollback turns REMOVED copies into WITHDRAWN (DRAFT when never published, review round 2), rebuilds the type and the one CHECK naming it (`Listing_published_dated`); the stock summary's plpgsql functions find the new type at their next call (proved by `test/migrations/listing-removed.e2e-spec.ts`).

- **A `ListingModerationService` in `listings`, not bare tx functions (implementation, 14/12)**: it owns the lock, the idempotence and the audit line like 10-03's `ShopSuspensionService`; `moderation` reaches it through `listings/public` (`.dependency-cruiser.cjs` now allows it). The admin list reads `Book` and `Store` through SQL joins inside `listings` rather than through `catalog/public`, which has no listing-level read: one query, keyset on `createdAt, id`, 20 a page; no `status` means « En ligne ».
- **The removal reason is read from the journal (implementation, 14/12)**: no new column; the last `LISTING_REMOVED` line per copy gives the reason, the date and the status to restore (fallback `WITHDRAWN` if the line was lost).
- **`LISTING_REMOVED` is thrown from `inventory` too (implementation, 14/12)**: `inventory` may not import `listings`, so `stock-movements` and `stock-alerts` build the same `ApiError` code themselves (two occurrences, rule of three). The stock threshold `PUT` is refused as well: « every seller write ».
- **Seller refusal sits after the row lock (implementation, 14/12)**: `MyListingsService.transaction()` reads the status under `FOR UPDATE`, so a removal racing an edit leaves either the edit before it or a 409, never an edit after.
- **Title-alias claims kept (implementation, 14/12)**: claims are read on `PUBLISHED` copies only, so a removed copy stops claiming without a release, and a restore gets them back; nothing written.
- **Criterion 7 on top of 15-06 (review round 2, 14/12)**: 15-06 landed first, so this story merged `develop` and carries the guard. The studio does NOT go through `MyListingsService.transaction()`: `DraftsService.publish` calls `MyListingsService.applyDraft(tx, …)`, which takes its own lock and used to republish any copy not PUBLISHED. Now `applyDraft` refuses `REMOVED` right after the copy's lock (and before the edition lock when the book changes), and `DraftsService` refuses it in `openForListing` (an open draft or a new one), `save` and `publish` (409 `LISTING_REMOVED`, nothing written, the draft kept so a restore finds it). The web's « Modifier » (`/seller/books/{id}`) maps that 409 to the removed page; a removed row never shows « Reprendre ».

## Security Questions (for the STRICT review)

- Who may act: `ADMIN` only. The seller can never write a `REMOVED` copy.
- Hostile input: reason, `q` (≤ 80, parameterised), ids.
- Private data: the admin list shows public copy facts only. The reason is shown only to the copy's seller.
- Proof: criteria 1–5 as e2e on the real test database, two shops, a hold in progress.

## Test Plan

- Unit: `shownStatus`, the transitions of `removeListing` / `restoreListing`, the seller write refusals.
- e2e `listing-removal.e2e-spec.ts`: public reads, seller writes, restore to the previous status, hold kept, idempotence, roles.
- Web: catalogue rows and overlay; « Mes livres » removed row.
- Browser (`cdt`): 390 px and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | removed copy hidden | `apps/api/test/listing-removal.e2e-spec.ts::removed copy leaves search, book page and storefront` |
| 2 | seller blocked, sees why | `apps/api/test/listing-removal.e2e-spec.ts::seller writes refused`; `apps/web/__tests__/my-books-removed.test.tsx::removed row shows reason`; `apps/web/__tests__/edit-page-removed.test.tsx::shows why the copy was removed, with the reason and « Nous contacter », never the studio` |
| 3 | restore to previous | `apps/api/test/listing-removal.e2e-spec.ts::restore returns the previous status` |
| 4 | hold kept | `apps/api/test/listing-removal.e2e-spec.ts::active hold survives removal` |
| 5 | idempotent, roles | `apps/api/test/listing-removal.e2e-spec.ts::double remove one line, non-admin 403` |
| 6 | both widths | `apps/web/__tests__/admin-catalogue.test.tsx::search and remove`; `apps/web/__tests__/admin-catalogue.test.tsx::restoring on a phone: the reason in a bottom drawer`; browser pass at 390 px and 1440 px done (tasks.md Result, review round 1; outside verify) |
| 7 | studio draft refused | `apps/api/test/listing-removal.e2e-spec.ts::studio draft of a removed copy refused, draft kept`; `apps/api/src/listings/apply-draft-removed.spec.ts::refuses a change of the copy alone, writing nothing`; `apps/web/__tests__/my-books-removed.test.tsx::edit page shows why, never the studio`; `apps/web/__tests__/edit-page-removed.test.tsx::a removed copy that cannot be read still never opens the studio`; `apps/web/__tests__/studio-page-removed.test.tsx::shows why the copy was removed, with the reason, never the form`; `apps/web/__tests__/listing-studio.test.tsx::story 10-04 review round 3 P2: the copy removed while the studio is open, the save refused 409 LISTING_REMOVED stops the saves and refreshes the page to « Retiré par Binah Shelf », never « Échec »` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file in one transaction (`psql -1`): every `REMOVED` copy goes back to `WITHDRAWN`, or to `DRAFT` when it was never published (`CASE WHEN "publishedAt" IS NULL`; say so before running it), the enum value is removed, and the migration's `_prisma_migrations` row is deleted. The journal lines stay.

## Review findings

### Round 1 — FAIL (sécurité / contournement) — 1 P1

- [x] P1 tasks.md Validation + `## Human to-do` — critère 6 non prouvé : « Catalogue » vérifié au curl seulement, vérif navigateur renvoyée à l'humain (contraire à la décision du 13/12) — fix: passe réelle `binah-heavy binah-serve` + `cdt` à 390 et 1440 sur `/fr/admin/catalogue` (recherche « ville », Retirer, tiroir téléphone / dialogue bureau, toast, Rétablir) et `/fr/seller/books/<id retiré>` (fr et en), sur une copie de base `*_browser` ; cocher la ligne Validation, supprimer la ligne Human to-do. — done: browser pass at 390/1440 (admin catalogue and seller removed page fr/en), Validation ticked, Human to-do line removed; the pass found the removed page did not name the book, fixed with a test.
- [x] P2 tasks.md Human to-do — critère 7 (brouillon du studio 15-06) rangé en action humaine alors que c'est du code — fix: retirer la ligne ; décision consignée ici : 15-06 est close mais pas encore fusionnée, la story fusionnée EN SECOND porte l'e2e « brouillon/publication d'un exemplaire REMOVED → 409 LISTING_REMOVED » (dette suivie par l'orchestrateur dans la note du run) ; Result dit où est passé le critère 7. — done: line removed, Result says where criterion 7 went.
- [x] P3 apps/api/src/catalog/in-stock-copies.ts:315 — un exemplaire retiré reste visible (photo, prix, boutique) sur l'étagère du lecteur et dans son panier en « Plus disponible » — fix: exclure REMOVED comme DRAFT dans la jointure, ou garder la ligne sans sa photo ; aligner le commentaire « hidden everywhere » du schéma ; test. — done: row kept as « Plus disponible » without its picture (`REMOVED_HIDES_PICTURE`), schema comment aligned, e2e « a reader's shelf keeps a removed copy… ».
- [x] P3 apps/api/src/inventory/stock-movements.service.ts:140 + apps/api/src/listings/listing-status.ts:478 — erreur `listingRemoved` définie deux fois — fix: une seule définition dans `common/errors` (ou test d'égalité). — done: one definition in `common/errors/listing-removed.ts`, re-exported by both modules.
- [x] P3 apps/api/src/listings/listing-moderation.service.ts:359 — vignette admin lit `l."photoUrl"` brut, ignore la couverture d'édition (15-01) — fix: même repli que `COPY_PICTURE`. — done: `COPY_PICTURE_URL` from `catalog/public`, e2e « « Catalogue » shows the picture readers see ».
- [x] P3 epics/epic-10-admin-and-support/index.md:73 — l'écart de frontière (jointures SQL Book/Store au lieu de `catalog/public`) n'est noté que dans plan.md — fix: l'écrire dans les Boundaries de l'index avec sa raison. — done: deviation written in the index Boundaries.

### Round 2 — FAIL (tests/spec) — 1 P1
- [x] P1 develop my-listings.service.ts:167-185 (applyDraft) + drafts.service.ts openForListing/save — after merging develop (15-06), publishing a studio draft of a REMOVED copy sets it back to PUBLISHED with no journal line (applyDraft takes its own lock, bypasses `transaction()`); plan.md:50/76 and Result claim the opposite — fix: during the merge of develop, `if (current.status === 'REMOVED') throw listingRemoved();` right after `this.lock` in applyDraft; refuse REMOVED in DraftsService.openForListing and save (read `row.listing.status`); keep the draft; e2e: open draft → owner removes → save 409 LISTING_REMOVED, publish 409 LISTING_REMOVED, copy still REMOVED, draft still present; correct plan.md:50/76 and Result
- [x] P2 plan.md:76 — criterion 7 traceability points at `listing-removal.e2e-spec.ts::seller writes refused`, which never touches drafts — fix: point at the new drafts e2e
- [x] P2 merge of develop — 9 textual conflicts (openapi.json, error-codes.ts, listings/public/index.ts, seller/books/[id]/page.tsx, book-row.tsx, lib/my-books.ts, en/fr.json, shared errors.ts); nothing tests that a REMOVED row hides develop's « Modifier »/studio entry — fix: extend my-books-removed.test.tsx: no « Modifier »/studio link on a REMOVED row, edit page renders RemovedState not the studio
- [x] P3 plan.md:75 — row 6 still says browser check owed (Human to-do) — fix: cite the Result's browser pass
- [x] P3 rollbacks/20261214150000_listing_removed.down.sql:18 — every REMOVED becomes WITHDRAWN, a never-published DRAFT becomes sellable — fix: `CASE WHEN "publishedAt" IS NULL THEN 'DRAFT' ELSE 'WITHDRAWN' END` (or journal before.status), assert in listing-removed.e2e-spec.ts
- [x] P3 e2e — cart/checkout (StockHolds.reserve) and sitemap exclusion of a REMOVED copy untested — fix: add both to the e2e
- [x] P3 e2e `active hold survives removal` — only asserts the hold stays ACTIVE — fix: convertHolderToSaleIn completes on a REMOVED copy
- [x] P3 my-listings.service.ts:318-329 — PATCH with `book` on a removed copy runs `references` before the REMOVED check (may answer REFERENCE_DECIDED) — fix: add a `book` change to the refusals list, or check REMOVED on the unlocked `seen` read

### Round 3 — PASS (security/bypass) — 0 P1
- [x] P2 apps/web/lib/listing-drafts.ts:236-246, listing-studio.tsx:150-170, studio/[draftId]/page.tsx:31-38 — studio opened directly on a removed copy's draft stays editable; autosave shows « Échec » without reason, leave guard blocks, reload reopens the form (spec 13/12: show « Retiré par Binah Shelf » + reason) — fix: GET /drafts/:id (or the studio page via getMyListing) leads to RemovedState when draft.listingId is REMOVED; saveDraft maps 409 LISTING_REMOVED to a stop reason "removed" that refreshes to RemovedState; web tests for the studio page and the autosave
- [x] P3 plan.md ## Rollback + tasks.md ### Rollback Notes — say every REMOVED copy goes back to WITHDRAWN, down.sql now returns never-published copies to DRAFT — fix: align both texts with the down.sql CASE
- [x] P3 apps/api/test/listing-removal.e2e-spec.ts (« active hold survives removal », last part) — PUT /v1/cart/items/:id accepts 200|404|409 — fix: assert the single code cart.service.ts:148 copyUnavailable gives
- [x] P3 apps/api/src/catalog/in-stock-copies.ts:321-322 — comment says a removed copy's photo is served nowhere; copyFacts (l.446) and order snapshots keep it for paid orders — fix: nuance the comment

### Round 4 — PASS (tests/spec) — 0 P1 (2nd consecutive PASS: fix and close)
- [x] P2 apps/web/app/[locale]/(seller)/seller/books/[id]/page.tsx:29-40 — no page-level test of the removed state on the edit page (criteria 2, 7) — fix: page test like studio-page-removed.test.tsx for EditBookPage (heading, « Raison : … », « Nous contacter », 404 never opens the studio); cite it on traceability rows 2 and 7
- [x] P3 plan.md:74 — traceability row 7 misses studio-page-removed.test.tsx and the listing-studio round-3 test — fix: add both
- [x] P3 apps/api/test/listing-removal.e2e-spec.ts — DRAFT remove → restore → DRAFT not tested; no chain pinning "last LISTING_REMOVED line wins" — fix: add DRAFT case and chain (WITHDRAWN, removed, restored, republish, removed with reason B → restore gives PUBLISHED, Mes livres shows reason B)
- [x] P3 apps/web/components/seller/studio/listing-studio.tsx:295 — publish 409 LISTING_REMOVED shows a form error instead of refreshing to the removed page — fix: router.refresh() as for save; test
- [x] P3 apps/web/lib/draft-autosave.ts:209-212 — "removed" stop leaves the indicator on « Enregistrement… » (offline leave guard then blocks) — fix: set a neutral/saved state on stop; test
- [x] P3 listing-removal.e2e-spec.ts last test — "online" filter: DRAFT/WITHDRAWN exclusion not proven — fix: add a WITHDRAWN copy and assert it never appears
- [x] P3 listing-removal.e2e-spec.ts — 403 check on restore reuses the remove reason — fix: distinct restore reason in the 403 case
