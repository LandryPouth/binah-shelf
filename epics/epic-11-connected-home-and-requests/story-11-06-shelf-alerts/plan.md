# Plan — Story 11-06

## Implementation Context

Likely files:
- a migration (`ShelfItem` baseline columns, backfill) and its rollback file;
- `apps/api/src/shelf/{shelf-alerts.rules,shelf-alerts.sweep,shelf.service}.ts`, `shelf/public/index.ts`;
- `.dependency-cruiser.cjs` (`shelf-boundaries` gains `notifications/public`, `catalog/public`);
- `apps/api/src/shelf/shelf-alerts.rules.spec.ts`, `apps/api/test/shelf-alerts.e2e-spec.ts`;
- `apps/web/components/shelf/*`, `apps/web/messages/fr.json` (`shelfAlerts`);
- regenerated OpenAPI files.

Search anchors: `shelf-boundaries`, `CatalogCopiesService`, `hasStock`, `stock-hold-sweep.service.ts`.

Execution mode: `STANDARD` (rules on own table; the boundary change is listed in the epic's approved `## Boundaries`). Scout pre-step: `no`.

Avoid: `apps/api/src/requests/*`, the home (11-07).

Validation focus: thresholds, the weekly cap, one message per return, baseline moves even when skipped.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **Threshold 5 % and 200 F**: below that a « drop » is noise (a 50 F rounding). A default, recorded here; the owner can change the constants.
- **The baseline moves even when nothing is sent**, so turning a switch on never releases a backlog.
- **Per-book alerts are out**: no board shows them, and P5 hides out-of-stock copies from the book page.
- **Assumption (owner absent): the baseline never climbs with a rise.** Criterion 2 (« a rise to 10 000 F then a fall to 9 500 F sends nothing ») contradicts the spec line « a price going up only moves `seenPriceXaf` up »: with the baseline at 10 000 F, 9 500 F is a 5 % drop and would be sent. The criterion wins: a rise leaves `seenPriceXaf` where it is, a drop is measured from the lowest price the reader was told of (or kept at). Cost: a copy that rises then falls back is announced only once below that price.
- **Only an announceable copy moves a baseline**: a copy withdrawn by its seller, or of a shop not approved (pending, refused, suspended: `store: null` from `CatalogCopiesService`), is never announced and its baselines wait for it to be public again. A drop on a copy sold out waits until it is back in stock (the « back in stock » message names the price then).
- **The weekly cap lives on the reader's items**: `max(ShelfItem.priceDropNotifiedAt)` per reader, read under the reader's shelf lock (`lockReader`, advisory class 606), with an index on `(userId, priceDropNotifiedAt)`. No table of its own: the cap is the shelf's, and a deleted account takes it with its rows.
- **One price-drop message per reader and run**, ref `ShelfPriceDrop` / the reader's id; params: the title and new price of the most recently kept copy among those that dropped in that run (read from the rows the run stamped), then how many copies dropped (digits). Back in stock: ref `Listing` / the copy's id, params title, shop, price. The renderers read the copies at send time (`REF_GONE` when nothing is left to say).
- **Concurrency (criterion 7)**: the sweep runs under the cron lock (`SHELF_ALERTS_SWEEP = 11`, every 15 min, 10 min timeout, 30 s minimum hold); under it, every baseline change is a conditional `updateMany` (where the old value still holds) in the same transaction as the outbox row, so two sweeps without the lock still tell a reader once.
- **The badge**: `droppedFromXaf` (an extra column, not in the spec) keeps the price shown struck through; `priceDropSeenAt` set by `POST /v1/shelf/price-drops/seen`, called by the page once it showed drops. Shown only while the copy is in stock under that price. The tile carries the board's glass overlay « Prix en baisse · −1 500 F »; the phone row a shadcn `Badge` in place of the condition.
- **Keeping a copy reads it once** (`CatalogCopiesService.copies`) instead of `isReachable`: the same rule (unknown, withdrawn or shop not approved is 404) and the baselines from the same read.
- **`shelf/public`** exports the module, `ShelfService` and `ShelfDropDto` (its `summary` is for the connected home, 11-07); a `shelf-public-only` rule keeps other modules out of the internals. The web's `ShelfCopy` is now `ShelfItemDto`; the cart's suggestions use the new `ListingCopy` alias.
- **The shelf's lead sentence** becomes the board's (« … On vous prévient quand un prix baisse ou qu’un livre revient en stock. »): 06-06 left it out until the alerts existed, and its test said so; that assertion now checks the sentence.

## Test Plan

- TDD: unit tests of the rules (thresholds, cap, rise then fall, return cycles); e2e of the sweep with consent, kind off and boundaries.
- Web Vitest: the shelf row's dropped price.
- Browser: `cdt` at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | weekly price drop | `apps/api/test/shelf-alerts.e2e-spec.ts::price drop once a week` |
| 2 | thresholds | `apps/api/src/shelf/shelf-alerts.rules.spec.ts::small drop and rise then fall are silent`; `apps/api/test/shelf-alerts.e2e-spec.ts::small drop and rise then fall are silent` |
| 3 | back in stock | `apps/api/test/shelf-alerts.e2e-spec.ts::back in stock each time` |
| 4 | kind off | `apps/api/test/shelf-alerts.e2e-spec.ts::kind off moves baseline` |
| 5 | boundaries | `scripts/lint-deps.test.mjs::lint:deps fails when shelf imports listings internals (story 11-06), naming the rule`; `scripts/lint-deps.test.mjs::lint:deps fails when shelf imports inventory internals (story 11-06), naming the rule` |
| 6 | shelf row | `apps/web/__tests__/shelf.test.tsx::dropped price`; `cdt` at 390 and 1440 px (dedicated browser agent) |
| 7 | two instances | `apps/api/test/shelf-alerts.e2e-spec.ts::two sweeps at once: one runs, and no reader is told twice` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run `apps/api/prisma/rollbacks/20261214130000_shelf_alerts.down.sql` in one transaction. It deletes the `SHELF_PRICE_DROP` and `SHELF_BACK_IN_STOCK` outbox rows, drops the added columns and index, and deletes the migration's `_prisma_migrations` row; the two enum labels stay (Postgres cannot drop them, harmless). The shelf itself is unchanged. Proven by `apps/api/test/migrations/shelf-alerts.e2e-spec.ts`.
