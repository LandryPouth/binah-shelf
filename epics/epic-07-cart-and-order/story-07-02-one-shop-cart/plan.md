# Plan — Story 07-02

## Implementation Context

Likely files:
- `apps/api/src/cart/{cart.controller,cart.service,cart.dto}.ts`, a suggestions read through `catalog/public` (the shop's in-stock copies, as the storefront reads them);
- `apps/api/test/cart.e2e-spec.ts` (extended);
- `apps/web/app/(reader)/cart/page.tsx`, `apps/web/components/cart/{cart-view,cart-line,cart-summary,cart-suggestions,cart-conflict}.tsx`, `apps/web/lib/cart.ts`, `apps/web/lib/cart-sync.ts` (one request at a time per line, 06-06's `shelf-sync.ts` pattern);
- `apps/web/components/cart/add-to-cart.tsx` (the conflict), `apps/web/app/(reader)/books/[slug]/page.tsx` (`OffersBar` only);
- `apps/web/components/shell/reader-navigation.tsx` (`CART_COUNT` removed);
- `apps/web/__tests__/cart.test.tsx`, `apps/web/messages/fr.json` (`cart`, `cartConflict`);
- regenerated OpenAPI files.

Search anchors: `CART_COUNT`, `OffersBar`, `KeepHeart` / `lib/shelf-sync.ts`, `EmptyState` in `packages/ui`, the shelf's `PUT /v1/shelf/{listingId}` client in `apps/web/lib/shelf.ts`, the storefront's copy list in `shops/storefront.service.ts` / `catalog`.

Execution mode: `STANDARD` (no migration, no new permission: the routes of 07-01's module). Scout pre-step: `no`.

Avoid: `apps/web/app/(reader)/books/[slug]/offer-row.tsx` beyond the add button's conflict handling (story 07-03 adds the « Recevoir » row on the same page); `orders`.

Validation focus: quantity never above available (server-side); the replace is atomic; the count stays right after each change; both widths match the boards.

## Technical Notes

- `state` is computed by the API from available stock (`IN_STOCK` seam), never by the browser.
- The count is server-read in the reader shell's layout for the first paint and then updated from each cart answer (the API returns `count` with every write). No polling.

## Decisions

- **The conflict is a 409 the browser turns into a drawer**, not a pre-check: the API is the one place that knows the cart's shop. The `replace` flag is a query parameter of the same put, so « Vider et ajouter » is one atomic request.
- **« Garder ce livre dans mon étagère » reuses 06-06's shelf API**: no new route.
- **Suggestions = 4 in-stock copies of the same shop, not in the cart**, by price then newest. Simple rules, no recommendation engine (rules S5, Hors MVP « recommandations IA »).
- **« Passer la commande » is disabled on a sold-out or over-available line** rather than silently fixed: the reader decides.

- **Owner's decision of 07/12/2026** (question 5): the conflict drawer's three actions as specified (« Terminer » → `/cart`, nothing added; « Vider et ajouter » → one atomic replace; « Garder dans mon étagère » → the shelf); an unpaid order does not block a new cart.

- **Two refusal codes for a quantity** (implementation): `COPY_UNAVAILABLE` when the copy is not public or nothing is available; `QUANTITY_UNAVAILABLE` with `details.available` when fewer are left than asked. 07-01's e2e that expected `COPY_UNAVAILABLE` for 3 of 2 now expects `QUANTITY_UNAVAILABLE`: a change of spec, the refusal itself is unchanged.
- **The 409 `CART_OTHER_SHOP` names the cart's shop** in `details.store` (`{ slug, name }`), `null` when that shop is no longer approved (it is never named then): the drawer takes a generic title, « Votre panier est chez une autre boutique », and « Voir mon panier ».
- **A replace that cannot add leaves the cart as it was**: the emptying and the put are one transaction, so a sold-out copy answers 409 and the old cart stays.
- **Removing the last line deletes the cart row** in the same transaction: the shop is free, `GET /v1/cart` answers `store: null`.
- **The count** is read by the signed-in layouts (`readCartCount`, `GET /v1/cart/count`) for the first paint, then replaced by each cart answer's `count` (`setCartCount`, an external store read by both bars); the next server read wins again. A failed read shows no count, never a guess.
- **The stepper sends one request at a time per line** (`lib/cart-sync.ts`, the model of `shelf-sync.ts`): taps during a request only move the wanted quantity, the last one is sent once the answer comes; a refusal brings the line back to the last saved quantity.
- **« prépare sous 24 h » is not shown**: no shop data says it (no fake data); it comes with 07-03/07-04. **« Livraison ou retrait »** shows « Retrait à la boutique » until 07-04, as the order of `/cart` is a pickup.
- **New e2e in their own file** (`cart-one-shop.e2e-spec.ts`), web tests in `cart-one-shop.test.tsx`: 07-01 is still in review on its branch, a separate file keeps its fixes and these from colliding. The traceability points to these files.
- **Review 1 — a line asking more than available** (`LOW`): − sends `min(quantity − 1, available)`, so one tap brings it to what the shop has and the order is possible again. The API still never saves more than available (a lowering above it stays 409 `QUANTITY_UNAVAILABLE`): the cart never holds a quantity the shop cannot give. The summary then says « Baissez d’abord la quantité… » rather than « Retirez… », kept for a sold-out or withdrawn line.
- **Review 1 — the count on the « réservé » state**: `RoleSection` reads `readCartCount()` and passes it to `SpaceForbidden`'s reader frame. The 404 page (`app/not-found.tsx`) is left as it is: its frame reads no session at all and shows « Se connecter » to everyone (since story 01-0x); a count beside it would contradict it, and giving the global 404 a session read is outside this story.
- **Review 1 — the count after a failed server read** stays empty until the next server read (a layout render), never a guess: `null` is also the signed-out value, so a cart answer alone cannot tell them apart. Comment of `cart-count-server.ts` says so.
- **Review 1 — « Ajouter au panier » on a copy already in the cart** sends nothing and says « Ce livre est déjà dans votre panier. » with « Voir »: the book page reads the cart's copies on the server (`readCartListingIds`, as it reads the shelf), so a put never sets a quantity back to 1. Another tab's removal leaves this page stale until it is read again; « Voir » then shows the cart as it is.
- **Review 2 — no order while a change is on its way**: `CartView` counts the changes on their way (a stepper run, a « Retirer », a suggestion added: each calls `onStarted`, then `onSettled`) and both order buttons wait while the count is above 0, so the order is always the cart on screen and a late PUT never makes a second cart behind it. A line's « Retirer » also waits for its own stepper run (`useLineQuantity` returns whether a request is on its way), so a late PUT never puts back a line just removed.
- **Review 2 — the bag's count = `/cart`'s count**: `count()` reads the lines, then `catalog.facts` (one statement, drafts left out, as `read` does), and sums only those; no suggestion read.
- **Review 2 — the book page keeps the full `GET /v1/cart`** for « déjà dans votre panier » (trade-off, finding refused): a lighter ids-only route would add an API route, its OpenAPI and tests for one indexed `LIMIT 4` suggestions query per signed-in book view. To revisit if the book page's server time shows it (12-0x performance work).
- **Review 3 — a withdrawn line says « Plus disponible »**, not the spec's « Plus en stock »: a withdrawn copy (shop no longer approved, copy taken back) is not out of stock, and « Plus disponible » is the catalogue's own word for it (`in-stock-copies.ts`). A sold-out line keeps « Plus en stock ». Both are dimmed and keep only « Retirer » (web test « a withdrawn line… »).
- **Review 3 — − / + wait while « Retirer » is on its way** (`cart-line.tsx`), the mirror of review 2's « Retirer » waiting for a quantity: a late PUT can never put back a line just removed.
- **The phone bar of the book page** shows « Ajouter au panier » when the book has one offer; with several, « Voir les offres » still leads to « Où l'acheter ».

## Test Plan

- e2e: quantity bounds, removal of the last line, replace, `state` values, suggestions, count.
- Web Vitest: stepper (bounds, one request at a time), the conflict drawer's three actions, empty state, the count after a removal.
- Browser: `cdt` at 390 and 1440 px against boards Panier, Panier-mobile, Panier-conflit-mobile.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | Quantity 3 of 3 saved; 4 → 409 `QUANTITY_UNAVAILABLE` with `available: 3`, line stays at 3 | `apps/api/test/cart-one-shop.e2e-spec.ts::quantity above available is refused`; `apps/web/__tests__/cart-one-shop.test.tsx::stepper: + stops at available, one request at a time, the last quantity sent once`; `apps/web/__tests__/cart-one-shop.test.tsx::a line of 3 with 1 left: one − asks for 1, never 2, and the order is possible again (review 1)`; `apps/api/test/cart-one-shop.e2e-spec.ts::line states` (a `LOW` line: 2 of 1 refused, 1 saved and `OK`) |
| 2 | Last line removed → empty cart, no shop, any shop next | `apps/api/test/cart-one-shop.e2e-spec.ts::removing the last line frees the shop`; `apps/api/test/cart-one-shop.e2e-spec.ts::two tabs: a quantity in one, a removal in the other — the last write wins (review 3)`; `apps/web/__tests__/cart-one-shop.test.tsx::a removal on its way: the line's − and + wait too, so no late PUT brings it back (review 3)` |
| 3 | Conflict drawer: finish → `/cart`, replace → only the new copy, keep → shelf, cart unchanged | `apps/web/__tests__/cart-one-shop.test.tsx::conflict: finish, replace, keep on shelf`; `apps/api/test/cart-one-shop.e2e-spec.ts::replace empties then adds`; `apps/api/test/cart-one-shop.e2e-spec.ts::two puts of two shops at once on an empty cart: one 200, one 409 CART_OTHER_SHOP, one shop (review 2)`; `apps/api/test/cart-one-shop.e2e-spec.ts::two replaces of two shops at once never mix shops (review 2)` |
| 4 | Sold-out line dimmed « Plus en stock », order disabled until removed | `apps/web/__tests__/cart-one-shop.test.tsx::sold-out line dimmed, order disabled`; `apps/api/test/cart-one-shop.e2e-spec.ts::line states`; `apps/web/__tests__/cart-one-shop.test.tsx::a quantity on its way: both order buttons wait for its answer, « Retirer » too`; `apps/web/__tests__/cart-one-shop.test.tsx::a removal on its way: both order buttons wait for its answer`; `apps/web/__tests__/cart-one-shop.test.tsx::a withdrawn line (shop no longer approved, copy taken back): dimmed, « Plus disponible », only « Retirer » (review 3)` |
| 5 | « Aussi chez Page 237 »: 4 of 6, none in the cart, « + Ajouter » updates the summary | `apps/api/test/cart-one-shop.e2e-spec.ts::suggestions: same shop, in stock, not in cart, at most 4`; `apps/web/__tests__/cart-one-shop.test.tsx::« Aussi chez Page 237 »: the API's suggestions, « + Ajouter » puts one and the summary follows`; `apps/web/__tests__/cart-one-shop.test.tsx::a suggestion on its way: both order buttons wait for its answer (review 3)` |
| 6 | Bag count 2 at both widths; 1 after a removal, no reload | `apps/web/__tests__/cart-one-shop.test.tsx::any page: the reader layout reads the real count, the bag shows it at both widths`; `apps/web/__tests__/cart-one-shop.test.tsx::bag count follows a removal`; `apps/api/test/cart-one-shop.e2e-spec.ts::count: GET /v1/cart/count is the copies in the cart, 0 when empty, own reader only, 401 signed out`; `apps/web/__tests__/cart-one-shop.test.tsx::a reader on a seller page (« réservé »): the reader's frame shows the real count too (review 1)`; `apps/api/test/cart-one-shop.e2e-spec.ts::count leaves out a line whose copy went back to draft, as the cart does (review 2)` |
| 7 | Empty cart fills the page with « Chercher un livre » | `apps/web/__tests__/cart-one-shop.test.tsx::empty cart fills the page` |
| 8 | `/cart` with 2 lines matches Panier and Panier-mobile at 390 and 1440 px | Browser, outside verify: headless Chromium at 390 and 1440 px on 11/12 (lines, stepper, « Aussi chez », summary column / glass bar, conflict drawer, empty state, bag count), recorded in `tasks.md` `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration, no data change.

## Review findings

### Round 1 — FAIL (adversarial, spec/tests)

- [x] P1 apps/web/components/cart/cart-line.tsx + apps/api/src/cart/cart.service.ts:132 — a `LOW` line 3/1 cannot be lowered: − sends 2, the API answers 409 QUANTITY_UNAVAILABLE, the line snaps back to 3; only « Retirer » gets out — fix: for a `LOW` line − sends `Math.min(quantity - 1, available)` (one tap back to what is available), and the API accepts a lowering even above what is available; web test: line 3/1 LOW, one − sends `PUT {quantity:1}` and the order button comes back; API e2e: lowering 3→2 with 1 available is accepted or answered as decided, recorded in Decisions
- [x] P2 apps/web/components/auth/role-section.tsx:50 — (not-found left as decided, see Decisions) `SpaceForbidden` renders `<ReaderShell>` without `cartCount`: a reader with 2 copies sees 0 on a seller page (criterion 6 « any page ») — fix: read `readCartCount()` server-side and pass it, like the `(reader)` and `(onboarding)` layouts; same in `app/not-found.tsx` when a user is signed in; test
- [x] P3 blocked text — « Retirez d'abord les livres qui ne sont plus en stock. » is wrong for a `LOW` line — fix: a text for the `LOW` case (lower the quantity)
- [x] P3 apps/web/lib/cart-count-server.ts — comment says « no count until the next cart answer », but `cartCountState(null)` stays `null` forever — fix: let a cart answer apply when the basis is null and the user is signed in, or correct the comment
- [x] P3 spec.md:16, :19 — still require « prépare sous 24 h » and the delivery line that plan.md:42 decided against — fix: one line in spec « decided / deferred to 07-03–07-04 »
- [x] P3 book page « Ajouter au panier » sends `PUT {quantity:1}`: a reader with 3 copies of it falls back to 1 with « Livre ajouté à votre panier. » — fix: when the copy is already in the cart, keep its quantity and say « Déjà dans votre panier » (link to /cart); test

### Round 2 — PASS (security/bypass angle), HEAD b6275dd

Fresh reviewer, blind on the full diff, then round 1 checked: all round-1 findings fixed. 0 P1. Round 1 was a FAIL, so STRICT needs a round 3 (fresh reviewer, tests/spec angle) after these fixes; P2-1 changes behaviour.

- [x] P2 apps/web/components/cart/cart-view.tsx:166,187 — « Commander » is enabled while a stepper PUT or a « Retirer » is still on its way: tap + then Commander → the order takes 2 copies, the late PUT creates a new cart with 3 (same with Retirer then Commander) — fix: lift a pending counter from `useLineQuantity` and `remove` into `CartView`, disable both order buttons while > 0; web test: the order button stays disabled while a PUT is unresolved
- [x] P2 spec.md Edge Cases « two replaces never mix shops » — no parallel test — fix: in `cart-one-shop.e2e-spec.ts`, `Promise.all` of a Page 237 put and a Feuillets put on an empty cart → one 200, one 409 CART_OTHER_SHOP, lines from one shop; two parallel `replace=true` puts from two shops → exactly one shop's lines
- [x] P3 plan.md:40 — stale sentence « The `SpaceForbidden` shell … is not wired » contradicts :45 and the code; tasks.md Pre-Implementation still says « built on the 07-01 branch… still in review » — fix: delete / update both
- [x] P3 apps/web/components/cart/cart-line.tsx:56 — « Retirer » during a stepper run: the DELETE can land before the in-flight PUT, which puts the line back after the « retiré » toast — fix: disable « Retirer » while the line's run is in flight (or chain it after the run)
- [x] P3 apps/api/src/cart/cart.service.ts:98 — `count()` sums every CartItem while `read()` drops lines whose copy went back to DRAFT → the bag can show more than /cart — fix: same `status <> 'DRAFT'` filter in `count()`, with a test
- [~] P3 apps/web/lib/cart.ts:23 — `readCartListingIds` runs the full GET /v1/cart (suggestions query included) on every signed-in book page — fix: a lighter read (the ids alone), or record the trade-off in Decisions — refused: a new ids-only route (API, OpenAPI, tests) for one indexed `LIMIT 4` query per signed-in book view; trade-off in Decisions, to revisit with the book page's performance

### Round 3 — PASS (tests/spec angle), HEAD 3219202

Fresh reviewer, blind, then rounds 1–2 checked: all fixed, the book-page refusal judged sound. 0 P1, 0 P2. Two consecutive PASS (round 2 security, round 3 tests/spec): the STRICT review loop is closed; the P3s below are fixed without a new reviewer.

- [x] P3 apps/web/components/cart/cart-line.tsx:120-145 — − and + still work while « Retirer » is on its way: a late PUT can bring the line back after the « retiré » toast — fix: disable the stepper while `removing`; web test: Retirer deferred → + disabled
- [x] P3 apps/web/components/cart/cart-view.tsx:257-266 — no test proves a suggestion add holds the order — fix: defer the suggestion PUT, assert « Passer la commande » and « Commander » disabled, then enabled once settled
- [x] P3 apps/web/messages/fr.json:1825 / cart-line.tsx `StockLine` — spec says « Plus en stock » for a withdrawn line, code says « Plus disponible » (the catalog's word), no Decision; no web test renders a WITHDRAWN line — fix: a Decision line (or align the text) and a web test (dimmed, only « Retirer », no stepper)
- [x] P3 tasks.md `## Result` — stale counts (API e2e 7, web 12, « 23/23 ») — fix: refresh with the final verify
- [x] P3 spec Edge Cases « two tabs: last write wins » — no test; low risk (cart lock, plain writes) — fix: a short e2e, or record why not in Decisions
