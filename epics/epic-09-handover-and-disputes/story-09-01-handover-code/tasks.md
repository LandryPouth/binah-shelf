# Tasks — Story 09-01

## Status: done

## Pre-Implementation

- [x] Epic 07 and story 11-08 landed on `develop` (`ai-flow status`); otherwise stop
- [x] Read spec.md, plan.md, boards Suivi-mobile and Vendeur-remise-mobile, 07-05's order page, 07-07's parcel page
- [x] Scout: every reader and writer of `Order.status`
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first: `handover-code.spec.ts`, `order-handover.e2e-spec.ts`
- [x] Migration, `handover-code.ts`, `handover.config.ts`, transition, route, per-account limit, reader DTO
- [x] Web blocks (reader, shop), « Remis » tab, fr + en keys, FAQ answer; OpenAPI regenerated (`heavy pnpm run generate:api`)

## Validation

- [ ] Commands of plan.md green via `heavy` (one verify at close)
- [x] Browser at 390 px and 1440 px, `/fr` and `/en`: ready order → code → entry → « Remise »

## Human to-do

- [ ] (before: deploy) Set `HANDOVER_CODE_SECRET` (random, 32+ bytes) in each environment's API variables; never rotate it while orders are ready (live codes change).
- [x] (before: deploy) Story 09-03 (lock escalation: blocked after 3 locks) has landed. 09-01 alone only slides a 15-minute window, so a shop could keep guessing while an order stays ready (review 1, P2). — obsolete (30/12/2026) : 09-03 est faite (blocage après 3 verrous, `handoverBlocked`).
- [ ] (later) Drop the throwaway databases `binah25_browser` and `binah25_test` (private copies for this story; the run does not `DROP DATABASE`).

## Result

- API: `POST /v1/seller/orders/:ref/handover`, `handoverCode` / `handedOverAt` on the reader's order, `HANDED_OVER` status, `HandoverCodeAttempt`, lanes `toHandOver` / `handedOver`, four error codes (fr/en). Migration `20261214190000_order_handover` with its rollback and a scratch-DB apply/rollback/re-apply test.
- Web: « Votre code de remise » (reader, both modes), « Remettre le colis » with 4 InputOTP boxes (`CodeBoxes length={4}`), « Remise · 16 déc. 15 h 04 » on both pages, lanes « À remettre » / « Remis cette semaine », FAQ answer no longer « bientôt ».
- Tests: targeted API unit + e2e (order-handover, per-account-limits, seller-orders, seller-parcel, orders, order-contact, checkout, reader-orders, mark-paid, new-order-email, migration) and web (seller-parcel, seller-parcels, seller-orders-page, handover-code, help-page, orders, order-contact, code-boxes, phone-code) green.
- Browser check (14/12, `cdt`, agents' Chrome, hosts `e0901r.localhost` / `e0901s.localhost`): servers via `binah-heavy binah-serve`, stopped after; API on `binah25_browser` (private copy of the dev DB, migrated with this branch; dev DB and `binah_test` untouched). Existing accounts `test.reader.0701@binah.local` and `test.seller.0703@binah.local` (L’Escale) with a scratch password in that copy only; two ready orders BNH-1412-0901 (pickup) / -0902 (delivery) inserted in the copy. Seen: reader block hidden then « 5 5 9 1 » at 390/1440 fr; shop page shows no code, wrong code « Encore 4 essais » with red boxes, right code « Remise · 14 déc. 3 h 48 »; list lanes in English at 1440; reader « Handed over on 14 Dec at 03:48 · pickup at the shop ». Found and fixed: after a wrong code the boxes lost the focus (now refocused, and focused on open).
  - Exactly that, and no more (review round 2): the grid above is what the browser showed. Not seen in the browser, covered by tests only: the lock (429) and its end, the delivery order's handover (BNH-1412-0902: no handover recorded as seen), the reader and parcel pages in English, the shop's parcel page at 390 px, the journal's « Commandes » line.
- Owed browser pass for AC8 (14/12, after merging develop with 15-06 and 16-04; `cdt`, one tab, closed after): servers via `binah-heavy binah-serve` on `binah36_browser` (private copy migrated with this branch, explicit URL; dev DB untouched), stopped after; existing account `test.seller.0703@binah.local` with a scratch password in that copy only, ready pickup order BNH-1212-0007. Seen: shop parcel page `/fr` at 390 px, page width 390 (no horizontal overflow), « Remettre le colis » opens « Demandez le code à Joël Tchoumi » with the 4-digit box focused; reader page `/en` at 390: « Your handover code », checklist, « I’ve checked, show the code » then « Code 0 2 8 6 » and « Say these 4 digits to the bookseller at L’Escale… »; shop parcel page `/en` at 1440: « Joël Tchoumi’s parcel », « Hand over the parcel », the right code closes it on the 4th digit: « Handed over · 14 Dec 13:53 · Code checked: the order is complete. »; reader page `/en` after: « Handed over on 14 Dec at 13:53 · pickup at the shop ». Console: only dev-mode font preload warnings. Noted, not changed: the timeline above the parcel says « Dec 14, 01:53 PM » (older helper) while the status line says « 14 Dec 13:53 » (`dayMonth`/`clockAt`, same as the 16-04 list).
- Review 1: `ORDER_HANDED_OVER` joins 10-02's journal under a new « Commandes » chip (`orders` kind, fr/en labels, the overlay's handover fields and statuses); lock escalation stays in 09-03, a precondition of deploy. Remaining: English pages still show French frozen handover labels (« demain », pre-existing 12-08 data).
- Review 2 (tests against spec, 0 P1): the lock-expiry step now tells « oldest + 15 min » from « newest + 15 min » (the right code passes once the oldest leaves the window; a wrong one relocks until the second-oldest + 15 min); 8 parallel wrong codes leave exactly 5 attempts; the no-leak check walks the bodies (no `handoverCode` key, the code in no text other than refs and times) instead of a regex that a year or a price could trip; AC6 proven at boot (`handover.boot.spec.ts`: building either service in production without the key fails naming it); the journal names the order by its ref (`orderRef` on the line, internal, never a change) and shows times as date and hour; the parcel page re-opens the boxes, emptied, when the lock's `until` passes; a known-answer vector pins the derivation; spec.md now states the random dev key, the 5th wrong code's 429 and the idempotent `POST /v1/orders` replay returning the code to its own buyer.

### Rollback Notes
