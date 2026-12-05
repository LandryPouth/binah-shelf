# Story 05-05 — L'étagère vue de profil et le résumé

## Status

planned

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

- [ ] Given published copies at 3 × 7 500 F and 1 × 5 500 F, and a draft at 2, when the owner reads the summary, then `copies` is 4, `titles` is 2 and `valueXaf` is 28 000.
- [ ] Given « Mes livres » at 1440 px, when it loads, then the eyebrow reads « 4 exemplaires · 2 titres · valeur 28 000 F » and no « Scanner » button shows.
- [ ] Given a book in « Stock bas » and one « Épuisé », when the shelf view shows, then the first spine's badge is blue, the second is dashed and dimmed, and each spine's label reads « {titre}, {n} en stock ».
- [ ] Given the « Stock bas » chip, when tapped, then the shelf shows only those spines; given a spine, when tapped, then the page scrolls to its row.
- [ ] Given 40 books at 390 px, when the shelf shows, then it scrolls sideways and the page itself never scrolls horizontally.

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Result
