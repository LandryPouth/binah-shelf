# Story 09-01 — Le code de remise

## User Value

When a parcel is ready, the reader sees a 4-digit code on their order page. At the handover (delivery at their door or pickup at the shop), after checking the books, they say it; the shop types it on its parcel page; the order reads « Remise » on both sides, with the date and time. It is the proof rule R2 asks for, and the condition epic 08 will use for payouts (A6).

**Must land first:** epic 07 (landed), epic 11's 11-08 (the parcel page's buyer block as it is after it).

## Requirements

- Migration:
  - `HANDED_OVER` added to `OrderStatus`, after `READY_FOR_HANDOVER`; `Order.handedOverAt?`, `Order.handedOverBy?` (the shop account that entered the code, or the owner in 09-03);
  - `Order.handoverCodeGeneration` (int, default 1): the code's generation (09-03 bumps it);
  - `HandoverCodeAttempt`: `id`, `orderId`, `actorId`, `ok` (bool), `createdAt`; index `(orderId, createdAt)`.
- The code (technical decision, plan.md):
  - derived, never stored: `code = HMAC-SHA256(HANDOVER_CODE_SECRET, orderId + ":" + generation)` reduced to 4 digits (0000–9999, leading zeros kept);
  - `HANDOVER_CODE_SECRET` required in production (refuse to start without it, as `payment.config.ts` does), in development and test without it, one random key per process, never written anywhere (plan.md Decisions: a literal key is refused by the secret scan; codes change when the dev API restarts, and a non-production environment with several instances sets the variable);
  - compared in constant time.
- Reader: `GET /v1/orders/{ref}` (07-05) gains `handoverCode` **only** when the order is the caller's and `READY_FOR_HANDOVER`; never before, never after `HANDED_OVER`, never on any seller or admin route. The same order body answers the idempotent replay of `POST /v1/orders` (same key, same buyer: the lookup is keyed on the buyer), so a replay made while the parcel waits returns the code to its own buyer, and to no one else.
- Shop: `POST /v1/seller/orders/{ref}/handover { code }` (`ownApprovedShop`, the order of the caller's shop):
  - `READY_FOR_HANDOVER` and the right code → `HANDED_OVER`, `handedOverAt = now`, `handedOverBy`, one `HandoverCodeAttempt` (`ok`), journal line `ORDER_HANDED_OVER`, in one transaction;
  - a wrong code → 422 `HANDOVER_CODE_WRONG` with the tries left; one attempt row (`ok = false`);
  - the 5th wrong code within 15 minutes is counted and answers 429 `HANDOVER_CODE_LOCKED` directly (not a 422 « 0 tries left »); from then on any code, even right, answers 429 uncounted, until the oldest wrong code of the window is 15 minutes old (sliding window; 09-03 extends this);
  - any other status → 409 `ORDER_NOT_READY` (or `ORDER_ALREADY_HANDED_OVER`, 200 idempotent when the same code is sent again after success);
  - counted in 14-03's per-account limits (`perUserHandover`).
- Web, reader (07-05's order page, both modes): a « Votre code de remise » block with the 4 digits large and spaced, and « Donnez-le seulement après avoir vérifié vos livres. » (fr/en). After handover: « Remise le 16 déc. à 15 h 04 ».
- Web, shop (07-07's parcel page, both modes; board Vendeur-remise-mobile): « Remettre le colis » opens a 4-digit input (shadcn `InputOTP`), « Valider la remise »; errors read the tries left or the lock's end; success shows « Remise · 16 déc. 15 h 04 ». The parcel list's tab moves the order to « Remis » (07-06's tabs gain it).
- `order-transitions.ts` gains `READY_FOR_HANDOVER → HANDED_OVER` (shop only, through this route).
- 10-01's FAQ « À quoi sert le code à 4 chiffres ? » answer stops saying « bientôt » (fr/en).

## Acceptance Criteria

- [x] Given Aïcha's order `READY_FOR_HANDOVER`, when she opens it, then she sees a 4-digit code; when the order is `ACCEPTED`, or when Page 237 or the owner reads it through any route, then no code is in any answer.
- [x] Given Page 237 types Aïcha's code, when it validates, then the order is `HANDED_OVER` with `handedOverAt`, one `ok` attempt and one `ORDER_HANDED_OVER` line exist, and both pages read « Remise » with the date.
- [x] Given a wrong code, when sent, then 422 with 4 tries left and the order unchanged; given 5 wrong codes in 15 minutes, then the 5th answers 429 `HANDOVER_CODE_LOCKED` and the 6th (even right) answers 429 too, uncounted.
- [x] Given another shop, a reader, or an order not ready, when the route is called, then 404/403/409 and nothing changes.
- [x] Given the right code sent twice (double tap), when both run, then one transition, one journal line, and both answers say handed over.
- [x] Given production without `HANDOVER_CODE_SECRET`, when the API starts, then it refuses to start, naming the variable.
- [x] Given a pickup order and a delivery order, when each is handed over, then the flow is the same and the reader's wording follows the mode (« retrait » / « livraison »).
- [~] Given the reader's page and the parcel page at 390 px and 1440 px in `/fr` and `/en`, when rendered, then they match boards Suivi-mobile and Vendeur-remise-mobile with shadcn components only. — partly: the browser saw the reader block at 390/1440 fr, the parcel page's wrong/right code and the list lanes in English at 1440 (tasks.md Result); the parcel page at 390 and both pages in English were not seen in the browser, only in tests.

## Edge Cases

- The order's shop is suspended (epic 10) while ready: the route answers `SHOP_NOT_APPROVED`; the owner can confirm by hand (09-03).
- A code with a leading zero (« 0427 ») is shown and accepted with its zero.
- The reader's account is anonymised before handover: the code stays on the order; the shop can still enter it if the reader gives it.
- Clocks: `handedOverAt` is UTC, shown in Africa/Douala in the reader's language.

## UX

Boards: Suivi, Suivi-mobile (code block), Vendeur-remise-mobile (code entry). `InputOTP`, `Button`, `AlertOverlay`, Toast from `packages/ui`. Code digits in the mono face, never selectable as a link.

## Out of Scope

A new code or a lock lifted early (09-03); the timeline and messages (09-02); disputes (09-04); any payout or commission (epic 08).
