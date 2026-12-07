# Epic 05 — Stock

## Intent

- Problem: once a copy is listed, the seller cannot change its quantity (`Listing.quantity` is set only at creation, `seller-listings.dto.ts` « changes wait for epic 05 »). Nothing records why stock moves, and nothing can hold the last copy for a checkout, so two buyers could both get it. *(repo-observed: `apps/api/prisma/schema.prisma` Listing, `apps/api/src/listings/`; user-stated: `docs/roadmap.md` row 05)*
- Actors: the owner of an approved shop, often on a phone; the future checkout (epic 07), which calls `inventory/public`; readers, who only see availability.
- Success signal: on « Mes livres » a seller sets « Petit Pays » 1 → 0 with « Vendu en boutique ». The movement shows with its author, reason and resulting 0, and the copy leaves the search. Twenty parallel holds on the last copy: one wins. 15 min later the copy is back. Works at 390 px and 1440 px. *(user-stated: roadmap row 05, rules S1–S4)*
- Appetite: 6 stories (story 05-06 added on 07/12/2026 after the owner's decision of 06/12/2026 in story 04-10: a per-book stock summary brings the no-word searches back under 100 ms).
- No-gos: no cart or checkout, and no sale triggered by a payment (epics 07/08: the API exists and is tested here). No reader back-in-stock alert (epic 11), no staff accounts, no admin stock correction (epic 10), no scanner (Phase 2), no WhatsApp or email alert. Must not change: epic 06 reader behaviour, beyond « available = on hand − held »; epic 04's creation rules, beyond the 999 ceiling.
- Assumptions:
  - (feasibility, riskiest) a `Listing.reservedQuantity` counter kept in the same transaction as each hold never lets availability go negative under 20 parallel holds, and the seam's `quantity - reservedQuantity > 0` keeps the 06-02 search p95. Tested by story 05-02.
  - (usability) stepper, then a required reason in a panel (drawer on mobile), is quick enough at the counter. Tested by story 05-01 in the browser at 390 px.

## Backbone

Backbone: see my stock → correct it with a reason (movement) → hold it for a checkout (reserve / expire / sell) → read its history → be warned when low → see the shelf at a glance → be found fast in the search without words

```text
s1
├── s2
│   └── s4
│       └── s5
└── s3

s6
```

- **Story 05-01 starts only after story 04-06 (« Mes livres » at `/seller/books`, in the Vendeur-stock layout) has landed on `develop`.** 04-06 itself waits for 04-05 (PR #52). Epic 05 adds its tools to that page. It does not build a second list.
- s1 is the walking skeleton: the stepper and panel on 04-06's rows → `inventory` API → conditional update and movement in one transaction → the reader search.
- s2 (holds) and s3 (history) run in parallel after s1. s2 owns `StockReservation`, `reservedQuantity`, the seam change in `catalog/in-stock-copies.ts` and the « Réservé » column. s3 owns the history routes and the history drawer and side panel (`apps/web/components/seller/stock-history*.tsx`). Shared files: `apps/api/src/inventory/inventory.module.ts` (one provider line each), `fr.json` (keys `stockHolds`, `stockHistory`), the generated OpenAPI files. s3 shows hold lines once s2 has landed: whichever lands second adds the labels it lacks.
- s6 is its own root: it needs 05-02's `reservedQuantity` and 04-10's one card per book, both on `develop` when planned. It owns the summary tables, their triggers on `Listing` and `Store`, and the summary path of `catalog/search.service.ts`; it changes no other story's files, except possibly `inventory/stock-holds.service.ts` (`reserve` in one statement, only if its deadlock test asks).
- s4 needs s2's `reservedQuantity` (the « Réservés » chip, « stock bas » on available stock). s5 needs s4's threshold (blue badge).
- Migrations: s1, s2, s4, s6. Never edit a landed migration folder. Each migration's timestamp comes after 04-05's `20261205100000_refused_isbn`, any 04-06 migration, and the migrations of 04-07 and 04-08 that have landed (planned 05/12/2026; they may run in parallel with this epic: pick the timestamp when the story starts, after every landed one).

## Boundaries

- allowed: `apps/api/src/inventory` (new: stock, movements, holds, thresholds) → `apps/api/src/identity/public`, `apps/api/src/shops/public` (`ownApprovedShop`), `apps/api/src/prisma`, `apps/api/src/common`, of the generated Prisma client only `client` and `enums`, `packages/shared`
- allowed: `apps/api/src/listings` → `apps/api/src/inventory/public` (the opening balance, written in `writeCopy`'s transaction); later `checkout` / `orders` (epic 07) → `inventory/public` only
- writes: `Listing.quantity`, `Listing.reservedQuantity` and `Listing.lowStockThreshold` only from `inventory` (amends epic 04's « `Listing` only from `listings` » for these three columns); `StockMovement` and `StockReservation` only from `inventory`. The catalogue seam `catalog/in-stock-copies.ts` only reads `Listing` columns, as today.
- forbidden: `inventory` → the internals of `catalog`, `listings`, `shops` or `identity`; `catalog` → `inventory`; any module → `inventory` internals (only `inventory/public`); `apps/web` deciding availability (the API answers it)
- Enforced by dependency-cruiser: rules `inventory-boundaries`, `inventory-public-only`, written by story 05-01; plus a test that no module other than `inventory` writes those three columns (`rg` over `quantity:` and the three column names in `apps/api/src`, in `inventory-writes.spec.ts`)

approved by: Landry Pouth (05/12/2026)

## Stories

1. [story-05-01-correct-a-stock](story-05-01-correct-a-stock/spec.md) — on « Mes livres », − / + then a required reason and an optional note make one movement; the quantity changes in one conditional update, never below 0, and the reader search follows; opening balances backfilled; ceiling 999 *(STRICT)*
2. [story-05-02-reserve-15-minutes](story-05-02-reserve-15-minutes/spec.md) — `inventory/public` holds copies 15 min, all-or-nothing and idempotent; holds expire by themselves; one hold wins the last copy; a sale converts a hold once; readers see available stock; the seller sees « Réservé »; a correction below the held count is refused *(STRICT)*
3. [story-05-03-movement-history](story-05-03-movement-history/spec.md) — « Derniers mouvements » for the shop and each book's full history: time, change, reason, note, author (« compte supprimé ») and quantity after *(STANDARD)*
4. [story-05-04-low-stock-alerts](story-05-04-low-stock-alerts/spec.md) — a threshold per book (default 1, 0 = no alert); the chips « Stock bas », « Épuisés », « Réservés » with counts; the row note; « N livres sont presque épuisés » on the storefront *(STANDARD)*
5. [story-05-05-shelf-view-and-totals](story-05-05-shelf-view-and-totals/story.md) — the spines of the books with their quantity badge, and « N exemplaires · N titres · valeur N F » above « Mes livres » *(QUICK)*
6. [story-05-06-search-stock-summary](story-05-06-search-stock-summary/spec.md) — a per-book stock summary kept by database triggers in the transaction of every stock, listing and shop write; the search without words reads it instead of grouping every copy, same answers, p95 back under 100 ms on 20 000 books (one budget again) *(STRICT)*

## Context Strategy

- Default execution mode: `STRICT` for s1 and s2 (a new module, a migration on the table every reader path uses, concurrency on stock). s3 and s4 are `STANDARD`; s5 is `QUICK`; s6 is `STRICT` (a migration with triggers on `Listing` and `Store`, the tables every reader path and stock write touch).
- Scout pre-step: story 05-02 only (every reader of `quantity`: `rg -n "quantity" apps/api/src apps/web --glob '!**/generated/**'`).
- Patterns in the repo:
  - the catalogue seam and its public-copy rule: `IN_STOCK` in `apps/api/src/catalog/in-stock-copies.ts`, `ShopStockReader` (`catalog/shop-stock.service.ts`), `catalog/book-page.ts` (« Dernier exemplaire », counts; reshaped by story 04-09 on 05/12/2026 into one row per in-stock offer, read it as it is when 05-02 starts). `in-stock-copies.ts` also loses its reference-status condition in story 04-08: whichever lands second merges `develop` first;
  - shop gate read `FOR SHARE` in the write's transaction: `ownApprovedShop` (`shops/public`), as `seller-listings.service.ts` uses it; `retriedOnce` there for unique-index races;
  - jobs: `@Cron` in `listings/photo-cleanup.service.ts`, `identity/session-cleanup.service.ts`; operator scripts: `apps/api/src/identity/scripts/grant-role.ts` (`admin:grant`);
  - rules shared web/API, held equal by a spec: `packages/shared/src/listings.ts` ↔ `apps/api/src/listings/listing-rules.ts` (`listing-rules.spec.ts`);
  - per-user rows on account deletion: `identity/public` `AccountDeletionHooks` (a user is anonymised with `deletedAt`, never deleted);
  - spine colours: `coverStyle(title)` of `packages/ui/src/components/book-cover.tsx`.
- Boards (`docs/design/maquette/`): `Vendeur-stock`, `Vendeur-stock-mobile` (the same component at 390 px), and `Vendeur-vitrine` for the storefront sentence. Board content left out (later epics): « N vendus ce mois », « Commande BNH-… », « en livraison » / « à préparer » (epics 07, 09); « N lecteurs attendent son retour » (epic 11); « · Brice » (no staff accounts); « Scanner » (Phase 2, not rendered).
- Test database: each worktree runs its e2e on its own `_test` database through `TEST_DATABASE_URL` in its ignored `apps/api/.env`.
- Shared generated files: `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`. On a conflict, take either side, then run `pnpm run generate:api`. In `fr.json`, each story adds its own top-level keys (`stock`, `stockHolds`, `stockHistory`, `stockAlerts`, `stockShelf`).
- Heavy operations (suites, verify, build, push, dev servers, commits whose hook runs the tests) go through `heavy`.

## Human prerequisites

- None outside the repo. Before 05-01: story 04-05 (PR #52) and story 04-06 merged on `develop`.

## Decisions / notes

- **Epic number 05, not `nextEpicNumber` 07** (05/12/2026): the project numbers epics by `docs/roadmap.md` rows (as epics 03, 04, 06). The Trello card is E05. No `epic-05*` folder on any branch; `ai-flow doctor` does not check epic numbers.
- Stock stays per listing (brief §6.1 « par annonce… jamais par la référence »), on `Listing` itself: on hand `quantity`, held `reservedQuantity`, available = their difference, computed by the API and the seam, never by the browser.
- Movement types: brief §6.2's list plus `RESTOCK` (« Réassort reçu »). Seller reasons map onto them in story 05-01.

## Decisions of the human (05/12/2026)

Asked by the coordinator in one round of 8; each answer is the recommended option, recorded in the stories as « décidé par l'humain le 05/12 ».

1. Q1 — one page: story 04-06 builds « Mes livres » at `/seller/books` in the Vendeur-stock layout (statuses, edit, withdraw stay its scope). Epic 05 adds the stepper, « Réservé », the correction panel, the stock chips and the shelf view. `/seller/stock` redirects to `/seller/books` (05-01).
2. Q2 — a new `inventory` module is the only writer of `Listing.quantity` and the new `Listing.reservedQuantity`, and owns `StockMovement` and `StockReservation`. Boundaries approved as proposed.
3. Q3 — reservation is an internal `inventory/public` API proved by e2e tests (last copy, expiry, double confirmation), plus a dev-only script to see a hold in the browser. No public HTTP route. The seller sees « Réservé »; a copy fully held reads « Épuisé » for readers (05-02).
4. Q4 — a correction below the held count is refused: 409 `STOCK_RESERVED` (05-02).
5. Q5 — only the owner of an approved shop corrects stock. The stepper stages a target; the panel (drawer on mobile) asks the reason. « + »: Réassort reçu (`RESTOCK`), Erreur de comptage. « − »: Vendu en boutique, Abîmé, Perdu, Erreur de comptage. Note optional, ≤ 200 characters. Drafts and withdrawn copies can be corrected. No staff or admin correction (05-01).
6. Q6 — low stock at ≤ 1 by default, per book 0–99 (0 = no alert); alerts in the app only: chip, row note, storefront sentence (05-04).
7. Q7 — the quantity ceiling becomes 999, at creation and in the database CHECK, in 05-01's migration.
8. Q8 — holds appear in the history as lines (« réservé », « libéré », « vendu ») that do not change the on-hand quantity shown. Movements are kept forever; the author of a deleted account reads « compte supprimé » (05-02, 05-03).

## Decisions / notes — after epic 04's simplification (05/12/2026)

- The owner's decision of 05/12/2026 (epic 04 index, « Decisions (05/12/2026) ») changes nothing in this epic's scope. It only touches the lines updated on that date: 05-02 (the public-copy rule has no reference status after 04-08; the book page lists every offer after 04-09), 05-03 (no admin correction of a book, a shop edits its copy's book in 04-07), and the migration timestamps and seam notes above. No story here refers to the desk for book sheets or to refused sheets beyond those lines.

## Decisions / notes — story 05-06 (07/12/2026)

- The summary tables (`BookStockSummary`, `BookOfferSummary`) are a `catalog` read model written only by the database triggers of 05-06's migration, never by TypeScript (guard `catalog/summary-writes.spec.ts`). No module writes anything new and no dependency is added, so `## Boundaries` is unchanged. Design and rejected options: `story-05-06-search-stock-summary/plan.md` `## Decisions`.

## Readiness

ready — the 8 questions were answered by the human on 05/12/2026 and the boundaries approved. Outside dependencies, not questions: 04-05 (PR #52) then 04-06 merged on `develop` before 05-01 starts. Story 05-01 is the first to run. Story 05-06 (added 07/12/2026): ready, no open question; 05-02 and 04-10 have landed.
