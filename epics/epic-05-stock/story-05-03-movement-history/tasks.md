# Tasks — Story 05-03

## Status

in-progress

## Pre-Implementation

- [x] Story 05-01 landed on the epic branch; otherwise stop
- [x] Read the `.mv` lines of board Vendeur-stock

## Implementation

- [x] Failing e2e: criteria 1–3
- [x] History routes, cursor, authors through `identity/public`
- [x] Web: « Derniers mouvements » in the panel, mobile drawer, a book's history overlay; OpenAPI regenerated

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px

## Human to-do

## Decisions

- **Hold lines (05-02 lands after this story):** only the types written today are worded: corrections by their reason (`stockHistory.reasons`, short forms: « Abîmé », not the panel's « Abîmé, retiré de la vente »), `OPENING_BALANCE` « Solde d’ouverture ». Every other type falls back gracefully, no code change needed later: the change column shows `stockHistory.types.<TYPE>.change` when the message exists, else the signed delta, else nothing (a hold has delta 0); the cause shows `stockHistory.types.<TYPE>.cause` when it exists, else « Mouvement de stock ». The lookups use `t.has`, so 05-02 only adds `types.RESERVATION|RESERVATION_RELEASE|SALE` to fr.json. `heldDelta` is not in the DTO (the column is 05-02's migration): 05-02 adds it to `StockHistoryLineDto` if the web needs it.
- **The row's title opens the book's history** (spec criterion 6), which changes 04-06's « the title opens its edit view ». The edit view stays one tap away: the history overlay's footer is « Modifier ce livre » (link to `/seller/books/{id}`). Outside the page's stock tools (`StockHistoryProvider`), the title stays the edit link, as 04-06's tests render it. *Point for the owner: if the edit view must stay a direct tap, another trigger is needed for the history (the spec says the title).*
- **No TanStack Query:** it is a dependency but no provider or query exists in the web app; a provider for one list was out of proportion. The lists are read with `fetchHistory` (through `fetchWithSession`) in a small hook, and read again when `StockCorrectionProvider`'s new `revision` counter moves (a saved correction, or a 409/404 that shows the stock moved meanwhile).
- **Gate:** both routes use `ownApprovedShop` (as a correction), so a pending or withdrawn-approval shop gets 403 `SHOP_NOT_APPROVED` (criterion 2), although « Mes livres » still lists its copies. Outside a transaction its `FOR SHARE` lasts the one statement.
- **Cursor:** base64url of `createdAt(ISO ms)|id`, decoded part by part; any value not of ours (length included) is 400 `INVALID_CURSOR`, not `VALIDATION_FAILED`. A cursor of another shop only places the page in time: the shop filter still applies.
- **Authors:** `identity/public` gains `accountAuthors(db, ids)`, one read per page; a deleted account is `{ deleted: true }` and nothing else leaves `identity` (no name, email or id in the answer). A line with no actor (backfilled opening balance, future holds) has `author: null`.
- **Time format:** « 10:42 » today, « hier », « 3 déc. », and « 3 déc. 2025 » for another year (not in the spec; avoids an ambiguous date after New Year), all in Africa/Douala.

## Result

- API: `GET /v1/seller/stock-movements` and `GET /v1/seller/listings/{id}/stock-movements` (`apps/api/src/inventory/stock-history.{controller,service,dto}.ts`, `stock-history-cursor.ts`), 20 a page newest first by `(createdAt, id)`; `accountAuthors` in `apps/api/src/identity/public/account-authors.ts`; OpenAPI and client regenerated (`StockHistoryLine`, `StockHistoryPage`, `StockMovementType` exported).
- Web: `apps/web/components/seller/stock-history.tsx` (provider, `.mv` line, panel list with « Voir tout », mobile link, book title trigger, one overlay paged with « Afficher plus »), `apps/web/lib/stock-history.ts` (fetch, `whenOf`, `signed`, `appendPage`); wired into `my-books.tsx`, `book-row.tsx`, `stock-correction.tsx` (`revision`, panel `children`), the page and the `myBooks` client messages (`stockHistory`).
- Tests: `apps/api/test/stock-history.e2e-spec.ts` (3, red 404 before the routes), `apps/web/__tests__/stock-history.test.tsx` (8); `client-messages.test.ts` expects the new namespace.
- Red→green: author mapping broken (name for a deleted account) → e2e « deleted account » red; ownership filter removed → « other shops 404 » red; tie-break of the cursor removed → « twenty lines then the next page » red (3 lines instead of 5); revision bump removed → « a saved correction tops the list » red; « compte supprimé » removed → « reason, note, author… » red. Each restored green.
- Browser (cdt, seed seller owning shop `feuillets`, own databases `binah_e0503` / `binah_e0503_test`): at 1440 a +3 « Réassort reçu » and a −1 « Abîmé : couverture déchirée » topped « Derniers mouvements » without reload, opening balances below, « Voir tout »; the row title opened the book's dialog with « Modifier ce livre ». At 390 the « Derniers mouvements » link above the table opened a drawer; a title opened the book's drawer (`data-overlay-mode="drawer"`). No console error.

### Rollback Notes

Read-only routes and components, no migration, no data change: revert the story's commits. Files: the API and web files above, `inventory.module.ts` (one controller, one provider), `identity/public/index.ts` (one export), `fr.json` (`stockHistory`), `client-messages.ts`, the generated `openapi.json` / `schema.ts` (regenerate with `pnpm run generate:api` after the revert).
