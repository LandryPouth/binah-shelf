# Plan — Story 07-04

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`Order` delivery snapshot columns and CHECK, `DeliveryAddress`) and its rollback file;
- `apps/api/src/orders/{checkout.controller,checkout.service,checkout.dto,handover-choice}.ts` (+ `handover-choice.spec.ts`), `orders.service.ts` (creation takes the choice), `delivery-addresses.ts`;
- `apps/api/src/shops/public` (`deliveryOptions`, from 07-03), `apps/api/src/cart/public`;
- `packages/shared/src/phone.ts` (Cameroon E.164; reuse the shops' phone rule of 03-02 if it already lives there);
- `apps/api/test/checkout.e2e-spec.ts`;
- `apps/web/app/(reader)/checkout/page.tsx`, `apps/web/components/checkout/*`, `apps/web/lib/checkout.ts`, `apps/web/app/(reader)/cart/page.tsx` (link only), `apps/web/app/(reader)/orders/[ref]/page.tsx` (mode and address), `apps/web/proxy.ts`;
- `apps/web/__tests__/checkout.test.tsx`, `apps/web/messages/fr.json` (`checkout`);
- regenerated OpenAPI files.

Search anchors: the phone normalisation of story 03-02 (`rg -n "E164|e164|\\+237" apps/api/src packages/shared`), `deliveryOptions` (07-03), `POST /v1/orders` (07-01), `TapRow`, `GlassBar`, `AccountDeletionHooks`.

Execution mode: `STRICT` (personal data, money amounts, migration, order creation). Scout pre-step: `no`.

Avoid: `identity` internals and the `User` model (no phone on the user); `shops` internals; `/v1/me*`.

Validation focus: fee and total computed server-side from current options; stale choices refused; personal data scoped to the reader and not logged; the snapshot complete for stories 07-05 to 07-07.

## Technical Notes

- `handover-choice.ts` is a pure function `(options, choice, now) → { mode, feeXaf, snapshot } | { stale }`, tested on its own.
- The idempotency key of 07-01 now covers the whole choice: a repeat with another choice and the same key answers the first order (documented).

## Decisions

- **The order's idempotency key moved from `/cart` to `/checkout`**: « Passer la commande » is now a link, so 07-01's two cart tests on the key were replaced, not dropped: `checkout.test.tsx` checks a lost answer (503) is retried with the same key, and a 409 `HANDOVER_CHANGED` retry too. 07-01's « cart changed in place → new key » is replaced by two guards (review rounds 1 and 2): the key lives for one mount of the checkout view, that is one visit (an order made leaves the page, « Payer » staying busy meanwhile, and the next visit mounts a new view with a new key: `checkout.test.tsx::one key per visit…`; no renewal inside the view, which never pays twice), and the cart the page showed, its books total and its lines (`cartKey`, `listingId:quantity` sorted), is sent with « Payer » and checked by the API (409 `CART_CHANGED`). The cart can still change while the page is open (another tab, a seller's new price, and `router.refresh()` after a 409 re-renders with the cart as it is) and the page keeps its key then: this is safe because every 409 is thrown inside the order's transaction, so it writes nothing under the key, and a changed total or a changed line (a book swapped for another at the same total) is refused instead of ordered. A cart changed in another tab after a lost answer (the first « Payer » did make the order) still gets that first order back (the API's `repeat`), which is the order the reader paid for.
- **Addresses belong to `orders`**, not identity: they exist for orders (§14.4/14.5), and identity stays the auth module. A reader's saved addresses are deleted by an `AccountDeletionHooks` hook; orders keep their snapshot.
- **The phone is copied on the order** (`recipientPhone`) as well as on the address: the order's record must not change when an address is edited or deleted.
- **No payment UI before epic 08**: the button keeps the board's words « Payer N F » because epic 08 plugs the payment drawer behind it. Until then it creates the order and shows « paiement à venir ». *(décidé par le propriétaire le 07/12/2026)*
- **Terms accepted = `termsAcceptedAt`** on the order (§10.2 « conditions acceptées »). The texts are linked, not copied. The policy page itself is epic 09's dispute policy.

- **Buyer phone** *(owner, 07/12/2026, question 8)*: no code at checkout; asked with the first address, saved with it and copied on the order. The data carries the later verification: `DeliveryAddress.phoneVerifiedAt` (null here) and `Order.recipientPhoneVerified` (false here), so a later story can verify the WhatsApp number through epic 03's `phone-verification` module and `PhoneCodeSender` with no change to orders already placed. Not a story of this epic: `docs/ideas.md`.

- **A stale choice is refused, never repriced** (implementation, 11/12/2026): `POST /v1/orders` carries `zoneId` (the zone's row id) and `feeXaf`, the fee the page showed. The settings write the zones anew on each save (07-03: `deleteMany` + `createMany`), so any save makes an old `zoneId` unknown; the sent fee is checked too, so a later change to how zones are saved cannot slip a new fee past the reader. Either mismatch, a district the zone does not serve, a mode that is not the zone's carrier, a pickup slot no longer offered or a saved address that is not the reader's: 409 `HANDOVER_CHANGED` with the options as they are (`details.options`, the shape of `GET /v1/checkout`), nothing written, the cart kept.
- **Pickup slot key = date + half** (« 2026-12-12-am »): today's morning starts at the next quarter hour, so its `from` moves while the page is open; its key does not. The order keeps the slot's words (« Samedi 12 déc. · 9 h – 12 h », with the minutes of today's start when it is today).
- **Zone coverage**: a zone serves a district it names (alike without case or accents, `districtKey` of 07-03), and « Reste de <ville> » serves any district of its city that no other zone names, so one district is always one fee. The web keeps the same rule in `lib/checkout.ts` (`zoneServes`), tested on both sides.
- **The phone rule moved to `common/phone/cameroon-phone.ts`** (was `phone-verification/phone-number.ts`, story 03-02): `orders` may not import `phone-verification` (epic 07's boundaries), and one rule must serve the shop's phone and the buyer's. `phone-verification` imports it from there; `packages/shared/src/phone.ts` still mirrors it, checked by `cameroon-phone.spec.ts`.
- **A pickup needs a slot**: a shop with no pickup hours offers no pickup row (no slot to freeze; the CHECK wants one). The cart's e2e fixture shop is now open every day.
- **Orders of story 07-01 keep no snapshot**: the snapshot columns are nullable, and the CHECK `Order_handover_snapshot` binds only rows with `termsAcceptedAt` (every order since 07-04), so the old rows stay valid and keep moving through their statuses. `OrderDto.handover` is null for them, and their page still reads the shop's address.
- **Saved addresses**: a new address equal to a saved one (same city, district, line, phone, name) is touched, not copied; with 5 saved, the least recently used is replaced (« the oldest unused one »). The cap holds under the account's and the cart's locks of the order's transaction.
- **Carrier's name stays off the reader's answers**: `GET /v1/checkout`, the 409 details and `OrderDto` never carry it (07-03: « never the deliverer's name »); it is on the order row for the shop (07-06, 07-07).
- **The books total is checked too: 409 `CART_CHANGED`** (review round 1, P2): `POST /v1/orders` carries `booksXaf`, the cart's total the page showed. The API compares it with the total of the prices read under the copies' locks (after `reserveIn`), so neither a line added in another tab nor a seller's new price can make « Payer 8 500 F » an order of another amount; a mismatch is 409 `CART_CHANGED` with `details.booksXaf` (the total now) and the French message, thrown inside the transaction (holds rolled back, no address saved, cart kept). The page shows the message, `router.refresh()` reloads the cart and its total, and the reader pays again with the same key. The field is required: every caller is the checkout page (the e2e fixtures send the cart's `booksXaf`). 07-01's « price changed while waiting for the lock » e2e now expects `CART_CHANGED` with the locked price, then the order at that price: the property (never the price read first) is kept.
- **The lines are checked too: `cartKey`** (review round 2): `POST /v1/orders` carries the cart's lines the page listed (`listingId:quantity`, sorted, comma-separated: `cartKeyOf` in `checkout.dto.ts`, the same in the web's `lib/checkout.ts`), compared with the cart's lines under its lock, at the same point as the total; a mismatch is the same 409 `CART_CHANGED`. An empty string is the empty cart. The field is required, like `booksXaf`.
- **The page's options follow the server page** (review round 2): the view keeps the shop's options in its state (a 409 HANDOVER_CHANGED replaces them at once), and newer options from the server page (after `router.refresh()`) replace them too; a 409 `SHOP_PAUSED` while the page is open shows the API's message and refreshes, so the summary says until when in place of « Payer ».
- **The migration is on the shared dev and test databases** (review round 1, P3): `20261211150000_checkout` is applied on `binah` and `binah_test` while other worktrees do not have it in `prisma/migrations`. Until 07-04 merges, no `prisma migrate dev` or `migrate reset` in another worktree (drift would offer to reset the shared DB; a reset of `binah_test` would drop this branch's schema under its e2e tests). Old code still inserts orders: the new columns are nullable or defaulted, and the CHECK binds only rows with `termsAcceptedAt`.
- **« Passer la commande » is now a link to `/checkout`**: the 07-01 direct creation and its key per cart content are gone from `/cart`; the checkout makes one key per visit and keeps it across retries (a retry after a lost answer, or after 409 HANDOVER_CHANGED, answers the order the key made, if any).
- **The shell's pills rise above a page's `GlassBar` on a phone** (`components/shell/shell-notices.tsx`): the browser check found « Confirmez votre adresse email · Renvoyer le lien » lying over « Payer » (both sat just above the tab bar), so a reader with an unconfirmed address could not pay on a phone. The pills now stack above any glass bar on mobile; desktop is unchanged.
- **The pause on `/checkout` is in the summary, where « Payer » would be**, not a banner (RULES: no permanent warning banner).

## Security Questions (for the STRICT review)

- Who may act: the signed-in reader on their own cart, addresses and orders.
- Hostile input: every free-text field bounded and trimmed; the phone normalised; `zoneId` and `addressId` checked to belong to the cart's shop and to the reader; amounts never accepted from the client.
- Private data: names, phones, addresses never in logs, never in another reader's answer, never visible to the shop before payment (07-06).

## Test Plan

- TDD: `handover-choice.spec.ts` (each mode, stale fee, stale zone, past slot), e2e for amounts, snapshot, addresses, ownership, pause.
- Web Vitest: mode switch (delivery ↔ pickup changes step 02 and the total), saved address prefill, phone error, the 409 refresh.
- Browser: `cdt` with an existing test account, delivery then pickup, at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | delivery snapshot and total | `apps/api/test/checkout.e2e-spec.ts::delivery to Bastos: fee 1 000 F, total 14 000 F, the snapshot holds zone, carrier, delay, name, phone, district, address and landmark` |
| 2 | pickup | `apps/api/test/checkout.e2e-spec.ts::pickup « Samedi · 9 h – 12 h »-like slot: CUSTOMER_PICKUP, fee 0, the shop’s address and that slot in the snapshot` |
| 3 | stale fee | `apps/api/test/checkout.e2e-spec.ts::fee changed after load: 409 HANDOVER_CHANGED with the new options, no order, no hold; the new fee then shows; an order paid before keeps 1 000 F`; `apps/web/__tests__/checkout.test.tsx::409 HANDOVER_CHANGED: the API's message, the new fee and total show, and the retry keeps the same key`; stale books total (review round 1): `apps/api/test/checkout.e2e-spec.ts::the cart changed after the page (another tab, a new price): 409 CART_CHANGED…`, `apps/web/__tests__/checkout.test.tsx::409 CART_CHANGED (a line or a price changed since the page)…`; stale lines at the same total (review round 2): `apps/api/test/checkout.e2e-spec.ts::a book swapped for another at the same total: 409 CART_CHANGED…`; the price under the lock on an accepted order: `apps/api/test/orders.e2e-spec.ts::a price changed while the order waits for the copy's lock…` |
| 4 | uncovered district, phone, terms | `apps/api/test/checkout.e2e-spec.ts::a district no zone covers with no « reste de la ville »: 409; a bad phone, missing terms or a field of the other mode: 400` (each 400 names its field only, on an otherwise complete body: review round 2); `apps/api/src/orders/handover-choice.spec.ts::a stale choice is refused, never repriced`; `apps/web/__tests__/checkout.test.tsx::« Reste de Yaoundé » refuses a district another zone delivers…` |
| 5 | saved addresses | `apps/api/test/checkout.e2e-spec.ts::a first order saves its address, prefilled next time; with 5 saved, a sixth replaces the least recently used` (and the same address typed again is touched, not copied: review round 2); `apps/web/__tests__/checkout.test.tsx::a saved address the zone serves comes first, chosen` |
| 6 | ownership and deletion | `apps/api/test/checkout.e2e-spec.ts::reader B never reads A's addresses nor orders to them; A's deletion removes them, A's orders keep their snapshot` |
| 7 | paused shop | `apps/api/test/checkout.e2e-spec.ts::a paused shop: GET says until when, POST answers 409 SHOP_PAUSED, nothing held`; `apps/web/__tests__/checkout.test.tsx::a paused shop: « Commandes en pause jusqu’au 26 déc. », no « Payer »` and `::the shop paused while the page was open (409 SHOP_PAUSED)…` |
| 8 | boards | `apps/web/__tests__/checkout.test.tsx::delivery: the shop's modes with their fees…` (the summary's rows), `::delivery then pickup…`, `::« Reste de Yaoundé »: a free district field…` and `::on a phone (boards Checkout-mobile, Checkout-recevoir-mobile)…` (review round 2); browser check (Playwright headless, outside verify) at 390 and 1440 px, recorded in tasks.md `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file (`psql -1`): drops `DeliveryAddress` and the `Order` snapshot columns (refused while an order holds delivery data unless the operator confirms the loss), deletes its `_prisma_migrations` row. Saved addresses are lost.

## Review findings

### Round 1 — PASS (security/bypass angle), HEAD 5e17d83 — 0 P1

- [x] P2 apps/api/src/orders/orders.service.ts:194-224, apps/web/components/checkout/checkout-view.tsx:120-133 — « Payer N F » commits to a books total the API never checks: a cart changed in another tab or a seller price change between showing /checkout and paying gives an order of a different total — fix: the page sends the books total (or a cart version) it showed; the API refuses a mismatch with 409 `CART_CHANGED` (inside the transaction, nothing written, like HANDOVER_CHANGED), the page refreshes and shows the new total with a clear message; API e2e + web test.
- [x] P3 apps/api/test/checkout.e2e-spec.ts:70-75 — no API test that the same key after a 409 creates the order — fix: in the "fee changed" e2e, retry with the same key and the fresh fee → 201, then a third call with that key → 200 with the same ref.
- [x] P3 apps/web/components/checkout/checkout-view.tsx:71,132 — no test that the key changes between visits or after a success — fix: web test: after a 201, render the view again, pay again, assert a different key.
- [x] P3 plan.md Decisions — « the cart cannot change on that page » is inaccurate (`router.refresh()` on 409 re-renders with a possibly changed cart, same key) — fix: reword: safe because a 409 writes nothing (and, after P2-1, a changed cart is refused).
- [x] P3 shared dev DB — the 07-04 migration is applied on `binah`/`binah_test`; other worktrees must not `migrate dev`/`migrate reset` until 07-04 merges — fix: note it in plan.md Decisions (the orchestrator notes it in the run's Reprise).
- [x] P3 tasks.md — Validation « Commands of plan.md green, via heavy » still unticked — fix: tick it after the verify.

### Round 2 — PASS (tests/spec angle), HEAD cf8459f — 0 P1 (second consecutive PASS: review loop closed)

- [x] P2 apps/api/test/checkout.e2e-spec.ts:233-240 — criterion 4 « acceptTerms missing → 400 » ticked but not proven: `withoutTerms` lacks `booksXaf`, so the 400 comes from it; only `code` is checked — fix: add `booksXaf: view.cart.booksXaf`, assert `details` names `acceptTerms` (and only it); same `details` assertion for the other bare `.expect(400)` checks at :235-240. — done: `withoutTerms` now carries the books total and the lines shown; every 400 of that test asserts `details` names its field only (`fieldsOf`).
- [~] P3 apps/web/__tests__/checkout.test.tsx:273-293 — the « key renewed after an order » test remounts, so deleting checkout-view.tsx:132 keeps it green — fix: same mount, after a 201 (push mocked), pay again and expect a different key. — set aside with the reviewer's alternative: the renewal inside the view (checkout-view.tsx:132) is dropped, as it could never run (after a 201 « Payer » stays busy and the page leaves); the key lives for one mount, which is what the remount test proves; plan.md Decisions reworded.
- [x] P3 apps/api/test/orders.e2e-spec.ts:193+ — the 07-01 lock-race test no longer exercises « the order copies the unit price read under the lock » on an accepted order — fix: keep a race on the accepting path (page shows 6200, price → 5000 before POST, spy puts 6200 back inside `reserveIn`; expect 201 with `unitPriceXaf: 6200`). — done: the accepting path races again (page 6 200 F, price 5 000 F before « Payer », 6 200 F put back inside `reserveIn`): 201 with `unitPriceXaf: 6200`, read back from the order row too.
- [x] P3 plan.md:30, orders.service.ts — only a changed total is refused, not a changed cart (swap a 5 000 F book for another at the same total) — fix: send a cart fingerprint (sorted `listingId:quantity`) and refuse with `CART_CHANGED` on mismatch (e2e + web), and fix the plan wording. — done: `cartKey` (sorted `listingId:quantity`) required in `POST /v1/orders`, compared under the cart's lock with the total, same 409 `CART_CHANGED`; e2e « a book swapped for another at the same total », web body tests; plan wording fixed; OpenAPI and client regenerated.
- [x] P3 delivery-addresses.ts:61-69, orderChoice — dedupe of an equal new address and « pickup + zoneId/address → 400 » have no test — fix: add both to checkout.e2e-spec.ts (count of saved addresses; rule names in `details`). — done: the addresses e2e types the same address again (other label, landmark and phone writing): one row, label and landmark updated; the validation e2e sends a pickup with `zoneId` or `address`: 400 `notForPickup` on that field.
- [x] P3 criterion 8 (phone) — no automated proof of the phone markup (header, TapRows « Recevoir »/« Adresse » and drawers, « + Nouvelle adresse », holdMobile note, GlassBar « Payer »); 390 px delivery with a saved address never seen — fix: one web test within the phone part, and a 390 px delivery pass in the browser record. — done: web test « on a phone… » (header, TapRows and their drawers, saved addresses with « + Nouvelle adresse », hold note, glass bar); 390 px delivery with a saved address in the browser, recorded in tasks.md.
- [x] P3 checkout.test.tsx:136, :295-303, checkout-view.tsx:470 — thin assertions: summary rows (Livres, fee, Total à payer) not proven; « Reste de Yaoundé » free district field untested; COPIES_UNAVAILABLE line marking not proven — fix: assert each. — done: the summary's rows asserted one by one (lines, Livres, fee, Total à payer); « Reste de Yaoundé » free district field sent, and a district another zone names refused; COPIES_UNAVAILABLE: the toast, then /cart marks the sold line « Plus disponible » and not the other.
- [x] P3 checkout-view.tsx:62, :141-157 — options never re-synced after `router.refresh()`; SHOP_PAUSED falls in the generic branch and « Payer » stays — fix: re-sync `options` from the prop or set `paused` on SHOP_PAUSED; web test. — done: newer options from the server page replace the view's; 409 `SHOP_PAUSED` → `paused`: the message, a refresh, and the summary says until when with no « Payer » (web test; checked failing without the re-sync).
