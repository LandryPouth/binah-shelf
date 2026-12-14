# Tasks — Story 10-04

## Status: done

## Pre-Implementation

- [x] The owner confirmed decision 6; story 10-03 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Admin-guichet, Vendeur-stock
- [x] List every reader of `ListingStatus` and how it treats `REMOVED`

## Implementation

- [x] Failing e2e: public reads, seller writes, restore, hold kept, idempotence, roles
- [x] Migration + rollback file; `removeListing`, `restoreListing`, `findListingsForModeration`; `shownStatus`
- [x] Admin listing routes in `moderation`; `AUDIT_KINDS`; OpenAPI regenerated
- [x] Guichet « Catalogue »: search, chips, rows, reason overlay, toast
- [x] « Mes livres » removed row; French copy

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px with the existing admin and seller test accounts (14/12, review round 1): see Result

## Human to-do

None.

## Result

Built on `c06eca34` (develop with 10-02 and 10-03).

- API: `ListingStatus.REMOVED` (migration `20261214150000_listing_removed` + rollback, proved by `test/migrations/listing-removed.e2e-spec.ts`); `ListingModerationService` (remove, restore, list) in `listings`, reached by `moderation`'s `AdminListingsController` (`GET /v1/admin/listings`, `POST /v1/admin/listings/:id/remove|restore`, `ADMIN` only); every seller write on a removed copy answers 409 `LISTING_REMOVED` (edit, photos, publish, withdraw, delete, stock movement, stock threshold); « Mes livres » reads `removal {reason, removedAt}` from the last `LISTING_REMOVED` journal line; public reads unchanged (they already keep `PUBLISHED`), `copiesWithStock` counts `REMOVED` as « Plus disponible ».
- Web: guichet tab « Catalogue » (`/admin/catalogue`: search, chips « En ligne · Retirés », rows, reason `AlertOverlay`, toast, « Voir sur la fiche » in a new tab); « Mes livres » removed row (title opens why, stock read only, counted in « Retirés »); the edit page shows `RemovedState` (reason, date, « Nous contacter ») instead of the form; fr/en copy.
- Shared: `LISTING_MODERATION_RULES` (checked against the API's constants in `listing-status.spec.ts`); error code `LISTING_REMOVED` in the three registries; audit codes were already registered by 10-02 (fr label of `LISTING_RESTORED` now « Exemplaire rétabli »).
- Tests: e2e `listing-removal.e2e-spec.ts` (6), migration e2e, API unit 1101 green; web `admin-catalogue.test.tsx` (6), `my-books-removed.test.tsx`; `admin-ideas` and `admin-journal` tab-order expectations gain « Catalogue ».
- Verify (closure, after review rounds 3 and 4): `TEST_DATABASE_URL=<binah27_test> heavy ai-flow verify --story` green on `9f055e04` (typecheck, test 1136 s, lint, lint:deps; scan clean on the diff since 9b42822c), evidence `.coding-flow/runs/2026-12-14T15-41-22-209Z-verify.json`. Earlier: green on `f8ef10f0` before the develop merge.
- Curl check (servers via `binah-heavy binah-serve` on the copy `binah27_browser`, existing admin and seller accounts with a scratch password there): `/fr|en/admin/catalogue` 200 with the expected fr/en texts, a seller sees no catalogue; remove → `REMOVED`, gone from `/v1/books/<slug>`, the storefront search and the `/fr/books/<slug>` HTML; seller `PATCH` → 409 `LISTING_REMOVED`; `/fr/seller/books` shows « Retiré par Binah Shelf », the edit page fr/en shows title, reason, « Nous contacter »; restore → `PUBLISHED`, back on all three. Servers stopped.
- Browser pass (review round 1, 14/12; `binah-heavy binah-serve` on `binah27_browser`, one `cdt` tab, closed after): at 1440 the « Catalogue » rows with thumbnails, « Retirer » opens the centred dialog, the copy leaves « En ligne » and shows under « Retirés » with « Retiré le 14 déc. : <reason> »; at 390 the same action opens the bottom drawer, the search « things » narrows the rows, « Remettre » with a reason → toast « « Things Fall Apart » est remis. », copy `PUBLISHED` and back on `/v1/books/<slug>`. Seller side: « Mes livres » at 390 shows « Retiré par Binah Shelf », stock read only; the title opens the removed page, fr and en, at 390 and 1440. Defect found and fixed with a test: that page did not name the book (heading now « Binah Shelf a retiré « <title> » de la vente. » / “Binah Shelf took “<title>” off sale.”).
- Criterion 7 (review round 2, P1): 15-06 landed first, so `develop` is merged here and this story carries it. The studio's publish did not go through `MyListingsService.transaction()` (`applyDraft` takes its own lock and republished any copy not PUBLISHED): `applyDraft`, `DraftsService.openForListing`, `save` and `publish` now refuse a REMOVED copy with 409 `LISTING_REMOVED`, nothing written, the draft kept. « Modifier » on a removed copy shows the removed page; its row never offers « Reprendre ». e2e `studio draft of a removed copy refused, draft kept`.
- Review round 2 P3s: the rollback makes a never-published removed copy a DRAFT again (WITHDRAWN otherwise); the e2e now also proves the sitemap drops a removed copy's book, a new checkout and a cart never take it, the paid hold still converts to a sale, and a PATCH of its book answers `LISTING_REMOVED` (checked before the edition lock).

- Review round 3 (PASS) and round 4 (PASS, tests/spec, the 2nd consecutive): the studio opened on a removed copy's draft shows why and stops saving (save or publish 409 `LISTING_REMOVED` → refresh to the removed page, indicator leaves « Enregistrement… »); page tests for `/seller/studio/{id}` and `/seller/books/{id}`; e2e: a DRAFT restored to DRAFT, the last removal decides the restore target and the reason shown, « En ligne » keeps WITHDRAWN and DRAFT out, exact 409 `COPY_UNAVAILABLE` on the cart.

### Rollback Notes

`psql -1 -f apps/api/prisma/rollbacks/20261214150000_listing_removed.down.sql` after reverting the merge: a removed copy that was ever published becomes `WITHDRAWN` (its seller could then republish it — say so first), one never published becomes `DRAFT` again (`CASE WHEN "publishedAt" IS NULL`), the enum is rebuilt without `REMOVED`, the migration row is deleted; journal lines stay. Proved on a scratch database by `test/migrations/listing-removed.e2e-spec.ts`.
