# Plan — Story 10-03

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`StoreStatus.SUSPENDED`, `Store.suspendedAt`) and its rollback file;
- `apps/api/src/shops/{shop-suspension.service,shop-list.service}.ts` + specs, `apps/api/src/shops/public/index.ts`;
- `apps/api/src/moderation/{moderation.module,admin-shops.controller,admin-shops.dto}.ts`, `apps/api/src/moderation/public/index.ts`, `apps/api/src/app.module.ts`;
- `.dependency-cruiser.cjs` (`moderation-boundaries`, `moderation-public-only`);
- `packages/shared/src/audit.ts` (two codes);
- `apps/api/test/shop-suspension.e2e-spec.ts`;
- `apps/web/app/(admin)/admin/shops/page.tsx` (or the `?kind=shops` view), `apps/web/components/admin/shops/*`, `apps/web/components/seller/suspended-state.tsx`, the seller layout's state switch, `apps/web/lib/admin-shops.ts`, `apps/web/messages/fr.json` (`moderation.shops`, `adminDesk.shops`);
- `apps/web/__tests__/admin-shops.test.tsx`, `apps/web/__tests__/seller-suspended.test.tsx`;
- regenerated OpenAPI files.

Search anchors: `approvedShop`, `inApprovedShop`, `ownApprovedShop`, `shopNotApproved`, `StoreStatus`, `ShopReviewService` (status change + journal in one transaction), `refused-state.tsx`, `AdminNavLinks`.

Execution mode: `STRICT` (authorization over other users' shops, a migration on an enum read everywhere, a new module). Scout pre-step: `yes`. List every reader of `Store.status` (API and web, about 16 files) and check each treats `SUSPENDED` as « not approved ». A place that tests `status !== 'REFUSED'` or similar is a bug to fix here.

Avoid: `apps/api/src/{cart,orders}/**`, delivery files of `shops` (story 07-03 runs in parallel; both edit `model Store`, so the second to land merges `develop` first).

Validation focus:
- a suspended shop is invisible on every public read;
- its owner can write nothing;
- only an admin suspends;
- the journal line commits with the change.

## Technical Notes

- `suspendShop` locks the store row (`FOR UPDATE`), checks the status, updates, records the journal line: one transaction.
- The seller layout already branches on the shop's status (onboarding states). `SUSPENDED` adds one branch.
- Prisma enum migration: `ALTER TYPE "StoreStatus" ADD VALUE 'SUSPENDED'`. The rollback file first moves any `SUSPENDED` row back to `APPROVED`, then recreates the enum without the value.

## Decisions

- Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 7 confirmed: a shop with paid orders in progress can be suspended (reason required); its orders wait for epic 09's support.

- **Suspension writes stay in `shops`**: `Store` is written only by `shops` (epic 03 rule); `moderation` calls `shops/public`.
- **The reason lives in the journal only**: one place for « why », read by the seller's state through `shops/public` (`lastSuspension(storeId)`), never a free-text column on `Store`.
- **No new visibility filter**: the suspension is proven through the existing predicates, which is the epic's riskiest assumption.
- **Scout of `Store.status` readers (14/12)**: public reads (`approvedShop`, `inApprovedShop`, public-stores, sitemap, delivery-options) and seller writes (`ownApprovedShop` in listings, inventory, photos, delivery settings, seller orders) all ask for APPROVED: SUSPENDED is hidden and locked with no change. Readers that had to learn SUSPENDED: `forgetOwner` (a suspended shop stays suspended when its owner deletes the account, as an approved one does), the PHONE_IN_USE lookups at submission and approval, `shopWhatsApp` (an accepted order keeps the shop's WhatsApp link, spec), the storefront PATCH (403 `SHOP_NOT_APPROVED` for a suspended shop, criterion 2; still 404 `NO_STORE` for a shop never approved, decision of 02/12), the onboarding page (a SUSPENDED case pointing to `/seller`), `/seller` (SuspendedState).
- **Two migrations**: `20261214120000_store_suspended` adds the enum value and `suspendedAt`; `20261214120100_store_suspended_phone` widens `Store_phone_approved_key` to APPROVED and SUSPENDED (a suspended shop keeps its number, so reinstating can never clash) and adds CHECK `Store_suspended_dated` (dated exactly when suspended). Two because PostgreSQL refuses a new enum value in the transaction that adds it. Rollbacks newest first; the first one rebuilds the enum without SUSPENDED (suspended shops go back to APPROVED, said in the file). Migration test `test/migrations/store-suspended.e2e-spec.ts`.
- **`ShopSuspensionService` in `shops`, not free functions**: it needs `AuditService` injected; exported with `ShopSuspensionModule` through `shops/public`, imported by `ModerationModule` (admin routes) and `SellerModule` (`GET /v1/seller/store/suspension`). Each change locks the row `FOR UPDATE` then writes the status and one journal line; doing it again returns the same state without a line; `onceMoreIfCrossed` retries a deadlock with the book-summary triggers.
- **List**: `GET /v1/admin/shops?q=&status=approved|suspended&cursor=&limit=`, by name then id, keyset cursor (`nextCursor`, as orders); `q` matches name or district without case or accents (`unaccent(lower())`); owner as « Prénom I. », never phone or email.
- **AlertOverlay gains a body slot and a confirm that can keep it open** (`onConfirm` answering `false`): the reason field lives in the confirmation itself (spec), and a short reason is said under the field without closing. Tested in `packages/ui/src/components/alert-overlay.test.tsx`.
- **`/help#contact`**: the help page's « Nous joindre » section gets `id="contact"` so « Nous contacter » lands on the contacts.
- Assumption (owner absent): `AUDIT_KINDS` is story 10-02's and not on `develop`; the journal codes are the plain `SHOP_SUSPENDED` / `SHOP_REINSTATED` (exported from `shops/public`), and 10-02 maps them under « Modération ».
- Assumption (owner absent): the admin may suspend their own shop; nothing in the spec forbids it and the journal names the actor.
- **Caches after a suspension (review round 1 P2, owner absent: the bound is kept, not purged)**: every API read is live and proven so in the e2e (search, `/v1/search/suggest`, book offers, `/v1/stores`, storefront 404, the home as `HomeService.home()` computes it). What may still show the shop for a while: the home (`HomeService` memo 60 s, `Cache-Control` 60 s, Next ISR `HOME_REVALIDATE_S` 60 s: about 2 min at most), the suggestions (`s-maxage` 30 s), the sitemap (1 h; the storefront it names already answers 404). Purging them would make `shops` call the catalog and the web server (a revalidation hook), for minutes of exposure on a rare act; a copy is never sellable meanwhile (cart, checkout and payment check the status live).
- **A suspended shop reads, never writes (review round 1 P2)**: « Mes livres » (`ownShop`, unchanged) and « Vos colis » (`ownApprovedOrSuspendedShop`, new in `shops/public`: approved or suspended, never pending or refused) stay readable; the web shows `SuspendedNotice` above them and renders them read-only (`MyBooks readOnly` outside the stock providers, `Parcels readOnly` without « Accepter » / « Préparer »). Every write still goes through `ownApprovedShop`, whose default refusal now says the shop is suspended (same code `SHOP_NOT_APPROVED`, review P3).
- **« Ajouter un livre » while suspended**: the seller bar keeps its « Ajouter un livre » (the layout reads no shop status); its page shows the suspension (`SuspendedState`) instead of the offer to apply for a shop. The edit view of a copy stays as it was for a shop not approved (readable, its save refused with the suspension's words).
- **Browser check after review round 1 (14/12, binah23_browser, L’Escale suspended in the copy, scratch password on its owner in the copy only)**: 390 px fr `/seller/books` (band, 5 copies, no « Ajouter un livre » in the page, no − / +, no stock panel) and `/seller/orders` (band, 1 to accept and 2 to prepare listed, no « Accepter » nor « Préparer »); 1440 px en `/en/seller/books` and `/en/seller/orders` (same, English band, the reason as typed); `/fr/seller/books/new` shows the suspension. No console error.
- **A late payment (review round 1 P2)**: `OrderPayments.payIn` reads the shop `FOR SHARE` after the order's lock and answers `SHOP_SUSPENDED` with nothing sold; the refund is epic 08/09's (Trello https://trello.com/c/pgHYpiK4).

## Security Questions (for the STRICT review)

- Who may act: `ADMIN` only, server-side `@Roles` and the roles-coverage spec.
- Hostile input: the reason (length, text only), the id (`ParseUUIDPipe`), the query (`q` ≤ 80, used as a parameter, never in raw SQL).
- Private data: the admin list shows the owner's first name and initial, never their phone or email. The seller sees only his own shop's reason.
- Proof: criteria 1–6 as e2e on the real test database, two shops, a reader, a seller, an admin.

## Test Plan

- The status transitions of `suspendShop` / `reinstateShop` are proven end to end in `shop-suspension.e2e-spec.ts` (suspend, reinstate, repeat, 409 from PENDING/REFUSED, concurrent double suspend); no separate unit test (review 2, P3: the transitions live in SQL under a row lock, a unit test would only mock it).
- e2e `shop-suspension.e2e-spec.ts`: public reads (search, book offers, stores, storefront), seller writes, reinstate, refusals, idempotence, roles.
- Web: admin shop list and reason overlay; seller suspended state.
- Browser (`cdt`): 390 px and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | suspended shop hidden | `apps/api/test/shop-suspension.e2e-spec.ts::suspended shop leaves search, book page, list and storefront` (suggestions and the home included); `apps/api/test/checkout.e2e-spec.ts::a shop suspended after the cart was filled: the order is refused, nothing held, no order (story 10-03)`; `apps/api/test/mark-paid.e2e-spec.ts::a shop suspended after the order was placed: not paid, nothing sold (story 10-03)` |
| 2 | owner blocked, sees why | `apps/api/test/shop-suspension.e2e-spec.ts::owner writes refused` (orders still readable); `apps/web/__tests__/seller-suspended.test.tsx::shows reason and contact`, `…::« Mes livres »: the band says why, the copies are listed, no « Ajouter un livre », no stock − / +`, `…::« Vos colis »: the paid order is listed, without « Accepter »`; browser check of `/seller`, `/seller/books`, `/seller/orders` (outside verify) |
| 3 | reinstate | `apps/api/test/shop-suspension.e2e-spec.ts::reinstated shop shows again` |
| 4 | refusals | `apps/api/test/shop-suspension.e2e-spec.ts::pending shop and short reason refused` |
| 5 | idempotent | `apps/api/test/shop-suspension.e2e-spec.ts::double suspend writes one line` |
| 6 | non-admin refused | `apps/api/test/shop-suspension.e2e-spec.ts::reader and seller get 403` |
| 7 | both widths | `apps/web/__tests__/admin-shops.test.tsx::search and suspend`, `…::reinstating on a phone`; browser check with `cdt` at 390 px and 1440 px, fr and en (outside verify) |
| 8 | pause kept, « Reprendre » refused | `apps/api/test/shop-suspension.e2e-spec.ts::a paused shop suspended then reinstated is paused again; « Reprendre » is refused while suspended` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file in one transaction (`psql -1`): every `SUSPENDED` shop goes back to `APPROVED` (say so before running it), the enum value and `suspendedAt` are removed, and the migration's `_prisma_migrations` row is deleted. The journal lines stay.

Run the `.down.sql` files right after the revert is deployed, newest first, in a maintenance window (review round 1 P3): the reverted Prisma client no longer knows `SUSPENDED`, so an unfiltered read of a suspended shop (`shopSlugs`, `shopContacts`, the admin queue) fails until they run. Between the phone index's step down and the `UPDATE` back to `APPROVED`, approving another shop with the same number would make the rollback fail cleanly (nothing lost): no approval during the window.

## Review findings

### Round 1 — PASS (security / bypass) — 0 P1

- [x] P2 apps/web/app/[locale]/(seller)/seller/books/page.tsx:34 + orders/page.tsx:30 — suspended seller sees MyBooks with live write controls (all 403 "must be approved"), empty shelf sends to onboarding, /seller/orders shows onboarding (seller-orders.service.ts:81,91 read via ownApprovedShop); suspended-state.tsx:12 comment claims reads stay open — fix: suspended state in getListingShop/seller layout, MyBooks read-only, SuspendedState/banner on /seller/orders and empty /seller/books; open order reads via ownShop (reads stay possible), browser check of both pages
- [x] P2 caches (home.service.ts:22 60 s + HOME_REVALIDATE_S 60, search.controller.ts:11 s-maxage 30, sitemap 1 h) — spec edge case "if any cache exists, prove it is not stale" unproved — fix: record the bound in Decisions (owner absent) or revalidate on suspension; extend e2e visible() to /v1/home and suggest
- [x] P2 apps/api/src/orders/mark-paid.ts:66-80 — a PENDING_PAYMENT order created before suspension still goes PAID and tellShop notifies a shop that cannot accept; spec says recorded for epic 09 but nothing recorded — fix: payIn reads Store.status → { ok:false, reason:'SHOP_SUSPENDED' } with test; note the refund on a Trello idea card (ideas live in Trello « 💡 Idées », not docs/ideas.md) and fix the spec line
- [x] P3 no e2e for cart → suspend → checkout COPIES_UNAVAILABLE without writes — fix: add it
- [x] P3 apps/web/lib/shops.ts:95-98 — getMySuspension returns null on any error (500 shows "no shop yet") — fix: only 404 NOT_SUSPENDED → null, throw otherwise
- [x] P3 SHOP_NOT_APPROVED message ("doit être validée…") served to a suspended shop — fix: suspension-specific message via ownApprovedShop refusal option
- [x] P3 components/admin/shops/all-shops.tsx:49-72 — stale responses not ignored (fast typing / filter change, readMore of old filter) — fix: request counter or AbortController
- [x] P3 Rollback Notes — Prisma client without SUSPENDED crashes unfiltered reads until .down.sql; phone index window — fix: say SQL runs right after the revert, in a maintenance window
- [~] P3 email banner hides main content at 390 px (pre-existing) — fix: record in the run note « Au retour » / separate PR, not in this story — not this story's diff: goes to « Au retour » of the run note

### Round 2 — PASS (tests / spec) — 0 P1 — second consecutive PASS (STRICT met)

- [x] P2 apps/api/src/orders/seller-parcel.service.ts:69 — parcel() still reads via ownApprovedShop: a suspended owner opening /seller/orders/<ref> gets 403 and the onboarding state — fix: parcel() via ownApprovedOrSuspendedShop, lock() (pick, ready) stays on ownApprovedShop; [ref] page shows SuspendedNotice and ParcelView read-only; e2e GET 200, PUT pick / POST ready 403 — done: parcel() reads via ownApprovedOrSuspendedShop, lock() unchanged; [ref] page shows SuspendedNotice and ParcelView readOnly (no « Accepter », ticks disabled, no « Colis prêt »); seller-parcel.e2e-spec.ts « a suspended shop reads its parcels but can act on none of them » (red before), seller-suspended.test.tsx two parcel cases (red before)
- [x] P2 apps/api/test/shop-suspension.e2e-spec.ts:232-233 — "owner writes refused" shop has no orders — fix: a PAID and an ACCEPTED order, suspend, listed (toAccept 1, toPrepare 1), accept / pick / ready each 403 SHOP_NOT_APPROVED, status and pickedAt unchanged — done in the same seller-parcel e2e test: PAID + ACCEPTED orders, suspended, listed (toAccept 1, toPrepare 1), accept / pick / ready each 403 SHOP_NOT_APPROVED, statuses and pickedAt unchanged
- [x] P2 spec edge case on caches narrowed to a bound — fix: line in the run note's « Au retour » (done by the orchestrator)
- [x] P3 sitemap — assert a suspended shop leaves the sitemap (visible() or sitemap e2e) — done: visible() reads /v1/sitemap/stores from just before the slug: true before, false while suspended, true after reinstating
- [x] P3 second suspension's reason — suspend, reinstate, suspend with a new reason → GET /v1/seller/store/suspension returns the new one — done in « reinstated shop shows again »
- [~] P3 plan promised unit tests for transitions — add them or drop the promise — promise dropped: the transitions are SQL under a row lock, proven end to end; Test Plan says so
- [x] P3 other seller writes — add POST /v1/seller/listings to "owner writes refused" — done: a draft create answers 403 SHOP_NOT_APPROVED, no row written

- **Browser check after review round 2 (14/12, binah23_browser, L’Escale suspended)**: 390 px fr `/fr/seller/orders/BNH-1212-0007` (accepted): band with the reason, the book's tick disabled, no « Colis prêt »; `/fr/seller/orders/BNH-1212-0009` (paid): band, « Acceptez d’abord la commande », no « Accepter ». No horizontal scroll. It caught a missing `storefront.suspended` in the page's client messages (console i18n error), fixed with a test in `client-messages.test.ts`; no console error after.
