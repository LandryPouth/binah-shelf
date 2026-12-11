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

- **The order's idempotency key moved from `/cart` to `/checkout`**: « Passer la commande » is now a link, so 07-01's two cart tests on the key were replaced, not dropped: `checkout.test.tsx` checks a lost answer (503) is retried with the same key, and a 409 `HANDOVER_CHANGED` retry too. 07-01's « cart changed in place → new key » has no equivalent: the key now lives for one visit of `/checkout`, and the cart cannot change on that page; a cart changed in another tab after a lost answer still gets the first order back (the API's `repeat`).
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
| 3 | stale fee | `apps/api/test/checkout.e2e-spec.ts::fee changed after load: 409 HANDOVER_CHANGED with the new options, no order, no hold; the new fee then shows; an order paid before keeps 1 000 F`; `apps/web/__tests__/checkout.test.tsx::409 HANDOVER_CHANGED: the API's message, the new fee and total show, and the retry keeps the same key` |
| 4 | uncovered district, phone, terms | `apps/api/test/checkout.e2e-spec.ts::a district no zone covers with no « reste de la ville »: 409; a bad phone, missing terms or a field of the other mode: 400`; `apps/api/src/orders/handover-choice.spec.ts::a stale choice is refused, never repriced` |
| 5 | saved addresses | `apps/api/test/checkout.e2e-spec.ts::a first order saves its address, prefilled next time; with 5 saved, a sixth replaces the least recently used`; `apps/web/__tests__/checkout.test.tsx::a saved address the zone serves comes first, chosen` |
| 6 | ownership and deletion | `apps/api/test/checkout.e2e-spec.ts::reader B never reads A's addresses nor orders to them; A's deletion removes them, A's orders keep their snapshot` |
| 7 | paused shop | `apps/api/test/checkout.e2e-spec.ts::a paused shop: GET says until when, POST answers 409 SHOP_PAUSED, nothing held`; `apps/web/__tests__/checkout.test.tsx::a paused shop: « Commandes en pause jusqu’au 26 déc. », no « Payer »` |
| 8 | boards | `apps/web/__tests__/checkout.test.tsx::delivery: the shop's modes with their fees…` and `::delivery then pickup…`; browser check (Playwright headless, outside verify) at 390 and 1440 px, recorded in tasks.md `## Result` |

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

- [ ] P2 apps/api/src/orders/orders.service.ts:194-224, apps/web/components/checkout/checkout-view.tsx:120-133 — « Payer N F » commits to a books total the API never checks: a cart changed in another tab or a seller price change between showing /checkout and paying gives an order of a different total — fix: the page sends the books total (or a cart version) it showed; the API refuses a mismatch with 409 `CART_CHANGED` (inside the transaction, nothing written, like HANDOVER_CHANGED), the page refreshes and shows the new total with a clear message; API e2e + web test.
- [ ] P3 apps/api/test/checkout.e2e-spec.ts:70-75 — no API test that the same key after a 409 creates the order — fix: in the "fee changed" e2e, retry with the same key and the fresh fee → 201, then a third call with that key → 200 with the same ref.
- [ ] P3 apps/web/components/checkout/checkout-view.tsx:71,132 — no test that the key changes between visits or after a success — fix: web test: after a 201, render the view again, pay again, assert a different key.
- [ ] P3 plan.md Decisions — « the cart cannot change on that page » is inaccurate (`router.refresh()` on 409 re-renders with a possibly changed cart, same key) — fix: reword: safe because a 409 writes nothing (and, after P2-1, a changed cart is refused).
- [ ] P3 shared dev DB — the 07-04 migration is applied on `binah`/`binah_test`; other worktrees must not `migrate dev`/`migrate reset` until 07-04 merges — fix: note it in plan.md Decisions (the orchestrator notes it in the run's Reprise).
- [ ] P3 tasks.md — Validation « Commands of plan.md green, via heavy » still unticked — fix: tick it after the verify.
