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

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px

## Human to-do

## Decisions

- **Hold lines (05-02 lands after this story):** only the types written today are worded: corrections by their reason (`stockHistory.reasons`, short forms: « Abîmé », not the panel's « Abîmé, retiré de la vente »), `OPENING_BALANCE` « Solde d’ouverture ». Every other type falls back gracefully, no code change needed later: the change column shows `stockHistory.types.<TYPE>.change` when the message exists, else the signed delta, else nothing (a hold has delta 0); the cause shows `stockHistory.types.<TYPE>.cause` when it exists, else « Mouvement de stock ». The lookups use `t.has`, so 05-02 only adds `types.RESERVATION|RESERVATION_RELEASE|SALE` to fr.json. `heldDelta` is not in the DTO (the column is 05-02's migration): 05-02 adds it to `StockHistoryLineDto` if the web needs it.
- **The row's title opens the book's history** (spec criterion 6), which changes 04-06's « the title opens its edit view ». The edit view stays one tap away: the history overlay's footer is « Modifier ce livre » (link to `/seller/books/{id}`). The page always renders « Mes livres » inside `StockHistoryProvider` (nothing real renders it without), so the former « edit link outside the provider » branch is gone (review P3-4): outside it, in a unit test of the bare list, the title is plain text. 04-06's test (`my-books.test.tsx`, « every status ») now renders the list as the page does and proves the real path: the title opens the history, its footer « Modifier ce livre » links to the edit view; the unused `myBooks.edit` message is dropped. *Point for the owner: if the edit view must stay a direct tap, another trigger is needed for the history (the spec says the title).*
- **No TanStack Query:** it is a dependency but no provider or query exists in the web app; a provider for one list was out of proportion. The lists are read with `fetchHistory` (through `fetchWithSession`) in a small hook, and read again when `StockCorrectionProvider`'s new `revision` counter moves (a saved correction, or a 409/404 that shows the stock moved meanwhile).
- **Gate (review P2-1, coordinator's decision, the repo convention of `shops/own-shop.ts`: reads use `ownShop`, writes `ownApprovedShop`):** both routes read the caller's shop through `ownShop` (no row lock; it now also says `approved`) and refuse 403 `SHOP_NOT_APPROVED` only a shop never approved. The statuses alone cannot say « was approved »: CHANGES_REQUESTED and REFUSED are decided only from PENDING (`shop-review.service.ts` `decide`), so they are set before any approval as well as when an approval is withdrawn by hand, and `reviewedAt` is set by every decision. The narrowest correct rule is the one « Mes livres » already uses (`seller/books/page.tsx`: « unapproved » = no approval and no copy): **approved now, or holding at least one copy** (a copy is written only through `ownApprovedShop`, so a shop with one was approved when it wrote it). A pending, draft, refused or asked-for-changes shop with no copy gets 403 (criterion 2 holds); a shop whose approval was withdrawn reads its history (e2e « a shop whose approval was withdrawn… »). On the web a 403 is a `refused` state, said once (« L’historique du stock n’est pas disponible pour votre boutique. ») with no « Réessayer »; the title still opens the book's overlay with « Modifier ce livre ».
- **Book history query (review P3-5):** ownership is checked first, then the page filters on `listingId` alone, so the `(listingId, createdAt)` index serves it.
- **Authors only on authored types (review P3-7):** `author` is mapped only for a seller's correction (`RESTOCK`, `MANUAL_ADJUSTMENT`, `DAMAGE`, `LOSS`, the types of `STOCK_REASONS`) and `OPENING_BALANCE`; every other type (holds, sales, returns, cancellations, admin corrections) gets `author: null` whatever its `actorId`, so a buyer's name never reaches a shop through its history.
- **« Afficher plus » (review P2-2, P2-3):** every read of the first page (another list, the overlay closed, a correction, a retry) starts a new generation; a next page asked for in an older one is dropped when it comes back. A failed next page keeps its lines and shows the failed copy with « Réessayer » (asks the same page again; after a 400 `INVALID_CURSOR`, reads the list again from the start).
- **« Derniers mouvements » reads only where the side panel shows (review P3-6):** gated by `useIsWide()` like `StockCorrectionAside`; on a phone only the link above the list reads them, on tap.
- **Cursor:** base64url of `createdAt(ISO ms)|id`, decoded part by part; any value not of ours (length included) is 400 `INVALID_CURSOR`, not `VALIDATION_FAILED`. A cursor of another shop only places the page in time: the shop filter still applies.
- **Authors:** `identity/public` gains `accountAuthors(db, ids)`, one read per page; a deleted account is `{ deleted: true }` and nothing else leaves `identity` (no name, email or id in the answer). A line with no actor (backfilled opening balance, future holds) has `author: null`.
- **Time format:** « 10:42 » today, « hier », « 3 déc. », and « 3 déc. 2025 » for another year (not in the spec; avoids an ambiguous date after New Year), all in Africa/Douala.

## Result

- API: `GET /v1/seller/stock-movements` and `GET /v1/seller/listings/{id}/stock-movements` (`apps/api/src/inventory/stock-history.{controller,service,dto}.ts`, `stock-history-cursor.ts`), 20 a page newest first by `(createdAt, id)`; `accountAuthors` in `apps/api/src/identity/public/account-authors.ts`; OpenAPI and client regenerated (`StockHistoryLine`, `StockHistoryPage`, `StockMovementType` exported).
- Web: `apps/web/components/seller/stock-history.tsx` (provider, `.mv` line, panel list with « Voir tout », mobile link, book title trigger, one overlay paged with « Afficher plus »), `apps/web/lib/stock-history.ts` (fetch, `whenOf`, `signed`, `appendPage`); wired into `my-books.tsx`, `book-row.tsx`, `stock-correction.tsx` (`revision`, panel `children`), the page and the `myBooks` client messages (`stockHistory`).
- Tests: `apps/api/test/stock-history.e2e-spec.ts` (4, red 404 before the routes), `apps/web/__tests__/stock-history.test.tsx` (12); `client-messages.test.ts` expects the new namespace; `my-books.test.tsx` proves the title → history → « Modifier ce livre » path.
- Review fixes: gate through `ownShop` (never-approved shops only refused), `author` only on authored types, book query on `listingId`, the deleted « parti » account cleaned by id, stale or failed « Afficher plus » handled, 403 not retried, no hidden fetch on phones, dead edit-link branch dropped, `heldDelta` deferred to 05-02 in spec.md.
- Red→green: author mapping broken (name for a deleted account) → e2e « deleted account » red; ownership filter removed → « other shops 404 » red; tie-break of the cursor removed → « twenty lines then the next page » red (3 lines instead of 5); revision bump removed → « a saved correction tops the list » red; « compte supprimé » removed → « reason, note, author… » red. Each restored green.
- Browser (cdt, seed seller owning shop `feuillets`, own databases `binah_e0503` / `binah_e0503_test`): at 1440 a +3 « Réassort reçu » and a −1 « Abîmé : couverture déchirée » topped « Derniers mouvements » without reload, opening balances below, « Voir tout »; the row title opened the book's dialog with « Modifier ce livre ». At 390 the « Derniers mouvements » link above the table opened a drawer; a title opened the book's drawer (`data-overlay-mode="drawer"`). No console error.
- Review fixes, browser recheck (cdt, same seed seller and databases; 22 extra dev movements on « Temps de chien » for paging, deleted afterwards): at 1440 « Derniers mouvements » showed 5 lines, the title opened the dialog with 20 lines, « Afficher plus » brought 24 and disappeared, « Modifier ce livre » in the footer. At 390, after a reload no `stock-movements` request was made until the « Derniers mouvements » link was tapped (one request then, drawer); the book's drawer paged 20 → 24. No console error.
- Verify after the review fixes (`heavy ai-flow verify --story …`): passed, 4 commands (typecheck, test, lint, lint:deps).

### Rollback Notes

Read-only routes and components, no migration, no data change: revert the story's commits. Files: the API and web files above, `inventory.module.ts` (one controller, one provider), `identity/public/index.ts` (one export), `fr.json` (`stockHistory`), `client-messages.ts`, the generated `openapi.json` / `schema.ts` (regenerate with `pnpm run generate:api` after the revert).
