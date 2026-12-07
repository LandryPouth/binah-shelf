# Story 05-05 — L'étagère vue de profil et le résumé

## Status

in-progress

**Must land first:** story 05-04 (thresholds, summary route). Mode: `QUICK`: a read-only view over data the earlier stories already serve, no migration, no new permission.

## Scope

- `GET /v1/seller/stock/summary` (05-04) gains `copies` (sum of `quantity` of published copies), `titles` (number of published listings) and `valueXaf` (sum of `priceXaf × quantity` of published copies, integer XAF).
- « Mes livres » header (board Vendeur-stock): the eyebrow « {copies} exemplaires · {titles} titres · valeur {valueXaf} F » above « Mes livres », with amounts formatted by `packages/shared` (« 1 984 000 F »). « Scanner » is not rendered (Phase 2).
- The shelf view under the header: one spine per book of the current filter, in list order. The colour comes from `coverStyle(title)` (`packages/ui` `book-cover.tsx`), the height varies as on the board, and a glass badge shows the quantity:
  - blue (`.low`) when « Stock bas »;
  - a dashed outline at reduced opacity when « Épuisé »;
  - `aria-label` « {titre}, {n} en stock ».
- A spine is a link to its row. The shelf scrolls sideways when the books overflow (390 px: 170 px high, 30 px spines; 1440 px: 230 px, 42 px).
- Tokens only (the board's raw hex become tokens); both widths; copy in `fr.json` (`stockShelf`).

## Acceptance Criteria

- [x] Given published copies at 3 × 7 500 F and 1 × 5 500 F, and a draft at 2, when the owner reads the summary, then `copies` is 4, `titles` is 2 and `valueXaf` is 28 000.
- [x] Given « Mes livres » at 1440 px, when it loads, then the eyebrow reads « 4 exemplaires · 2 titres · valeur 28 000 F » and no « Scanner » button shows.
- [x] Given a book in « Stock bas » and one « Épuisé », when the shelf view shows, then the first spine's badge is blue, the second is dashed and dimmed, and each spine's label reads « {titre}, {n} en stock ».
- [x] Given the « Stock bas » chip, when tapped, then the shelf shows only those spines; given a spine, when tapped, then the page scrolls to its row.
- [x] Given 40 books at 390 px, when the shelf shows, then it scrolls sideways and the page itself never scrolls horizontally.

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Decisions

- **Totals over published copies only, in the API.** `copies`, `titles` and `valueXaf` join the 05-04 summary in the same one-pass query (`FILTER (WHERE status = 'PUBLISHED')`); the value is summed in `bigint` and returned as a JS number (exact far past 2³¹: 999 copies × 500 000 F × many titles). The page computes no total: without the summary (its request failed) the eyebrow is not shown, the shelf still is.
- **One shared eyebrow string.** `stockShelf.totals` uses ICU plurals for « exemplaire(s) » / « titre(s) » and receives the value already formatted by `formatXaf` (packages/shared), so « 28 000 F » keeps its narrow no-break spaces.
- **The shelf follows the filter, heights follow the book.** One spine per row shown (same `keeps` as the table), in list order; the board's height rule `150 + (i × 31) % 60` is applied with `i` = the book's place in the whole list (a book keeps its height when a chip filters), as a share of the room above the plank so the 170 px phone shelf keeps the rhythm.
- **Tokens for the board's hex.** Low badge `#2563A6`/white → `bg-accent text-surface`; plank `#11151B` → `border-ink`; dashed `#8A93A0` → `border-muted`; spine edge → `ring-ink/50`; the quantity badge is the shadcn `Badge` in a new `glass` variant (packages/ui badge.tsx), the low one in the default variant with `bg-accent` (review P1-1: `default` + the `glass` utility painted every badge in `bg-primary`).
- **Spine → row is a fragment link.** Each row gets `id="livre-<listingId>"` and `scroll-mt-24` (clear of the sticky bar); the spine is a `next/link` to the bare anchor `#livre-<id>` (the page keeps its `?filtre=`), no client script; the row is `tabIndex={-1}` with the shell's focus ring, so the keyboard focus follows the scroll (review P2-4).
- **Shadcn only.** The sideways scroll is the `ScrollArea` of packages/ui with `orientation="horizontal"` (no `overflow-auto`), the badge is `Badge`; checked with story 01-06's `findNativeIn` (no finding in the three changed components).

## Result

- API: `GET /v1/seller/stock/summary` answers `copies`, `titles`, `valueXaf` (apps/api/src/inventory/stock-alerts.{dto,service}.ts); OpenAPI and `@binah/openapi-client` regenerated.
- Web: `StockTotals` (eyebrow) and `StockShelf` (apps/web/components/seller/stock-shelf.tsx) in « Mes livres »; rows carry their anchor id (book-row.tsx); copy under `stockShelf` in fr.json.
- Tests: `apps/api/test/stock-alerts.e2e-spec.ts` (criterion 1, the published-only rule, other shops, a value past 2³¹; the 05-04 counts test now also checks the totals); `apps/web/__tests__/stock-shelf.test.tsx` (criteria 2–5: eyebrow text and plurals, no « Scanner », spine labels/colours/badges, « Stock bas » filter, spine href → row id, the horizontal `ScrollArea` with `w-max` list and `flex-none` spines, the 170/230 px heights and 30/42 px widths).
- Criteria 2 and 5 are proven in jsdom (classes, structure, the ScrollArea viewport's `overflow-x: scroll` / `overflow-y: hidden`); the in-browser check at 1440 / 390 px could not run in this session (starting the dev servers was refused by the agent's permission layer) and is left for the review.
- Review fixes: non-low badges use the new `glass` variant of `Badge` (no `bg-primary` under them; test asserts it); the spine's colour, edge, dashes and the « Épuisé » dimming moved to an inner `shelf-spine-body` layer, so the badge and the link's focus ring stay at full opacity; a light hover (`ring-2 ring-ink` on that layer); rows are `tabIndex={-1}` targets; spine names carry the condition (then the edition) when two spines share a title, still « {titre}, {n} en stock »; summary DTO fields `copies`/`titles`/`valueXaf` typed `integer`, their descriptions say copies held for a checkout count; OpenAPI and client regenerated.

### Browser check (2026-12-07, after the review fixes)

`check.sh` with 45 published titles / 90 copies seeded:
- 1440 px: eyebrow « 90 exemplaires · 45 titres · valeur 434 700 F » (matches the database), no « Scanner »; page scrollWidth 1435 ≤ 1440.
- 390 px: 45 spines, shelf scrolls sideways (1594 px content in 354 px), page scrollWidth 390 = innerWidth.
- Badges: 19 low badges use the default (accent) variant; 25 in-stock and 1 sold-out use `glass` (white glass). Sold-out badge opacity 1, only the spine body at 0.35.
- Spine click brings the row into view at both widths, URL hash `#livre-<id>`.
- Console: only the Next dev HMR WebSocket error.
Criteria 2 and 5 ticked from this check.
