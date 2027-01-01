# Story 08-13 — La libération du séquestre

## User Value

Since 08-04 the money of a paid order is recorded as held. Now it moves: 24 hours after the reader gave the code (owner decision 3), it becomes available to the shop and our fees become revenue. A dispute freezes it. An order never handed over is never released, and the owner is told once at 7 days. The reader and the shop each read on the order's page where the money stands.

**Must land first:** 08-04 (and so 08-03). 09-01, 09-03, 09-04 and 09-05 are landed.

## Requirements

- **Release job**, every 10 minutes, under a cron lock. It goes through every open `OrderEscrow` (`closedAt` null), page by page, so that frozen orders never hide the others. Each order is released in its own transaction; one that fails is reported and does not stop the rest.
- An order is released when all of this is true, read again once its row is locked:
  - it is `HANDED_OVER` (by the code or by the owner, 09-03) and `handedOverAt` is at least `ESCROW_RELEASE_HOURS` (24) plus 5 minutes ago, on the database's clock;
  - no dispute is open on it;
  - no refund is owed and not yet booked: a dispute settled with `REFUND_ALL` or `REFUND_ITEMS` while `refundBookedAt` is null;
  - the money held is the one expected: the order's total less the refunded books and their part of the reader's fee.
- The release writes, in one transaction: `closedAt` and `closedAs = RELEASED` (only if still open), the ledger's entry (L5 to L8, L11, L13 of 08-04), and the journal line `ESCROW_RELEASED`. **The parts** come from one function of `payments`, `escrowParts(order, refundedBooksXaf)`, on `shopShareXaf` and `refundedFees` (08-03): nothing is prorated elsewhere. A release is never undone. Its accounts and sides are in the closed list of 08-04 (`story-08-04-ledger-and-escrow/spec.md`, « What each entry may write »); the database also requires the order as its origin, so one release per order, but does not check the share between the shop and our revenue, nor that all the money held is released: this story proves both.
- `disputes/public` gains `openOn(db, orderId)`: whether a dispute is `OPEN`, `SHOP_ANSWERED` or `ESCALATED`. Refunds owed come from `outcomeOf`, which exists.
- A held amount that is not the expected one: no release, and the owner is told once per run (`ESCROW_MISMATCH`, Sentry).
- **7 days.** An order still `PAID`, `ACCEPTED` or `READY_FOR_HANDOVER` 7 days after `paidAt`, with money held: `lateAlertAt` and the journal line `ORDER_NOT_HANDED_OVER_7D` are written once, then one email goes to each `ADMIN` account with a confirmed address (one email per run, all the new orders in it). Nothing is released or refunded.
- Guichet: « À traiter » says « N commandes payées, pas encore remises après 7 jours », linked to « Commandes », which lists them (ref, shop, paid on, amount held, « Litige ouvert » if so), oldest first, each opening its order. The list is read live: an order leaves it once handed over or refunded. `GET /v1/admin/escrow/late`, `@Roles('ADMIN')`.
- `GET /v1/orders/{ref}/escrow` (its buyer) and `GET /v1/seller/orders/{ref}/escrow` (its shop, approved or suspended): `{ escrow: { state, releasesFrom, disputeUntil, closedAt } | null }`. `state`: `HELD`, `HELD_STOPPED` (handed over; releases off, amount not the expected one, or its time passed more than 1 h ago), `RELEASING` (its time has passed), `HELD_DISPUTE`, `HELD_REFUND`, `RELEASED`, `REFUNDED`. `releasesFrom` = handover + `ESCROW_RELEASE_HOURS`, only for `HELD` while still ahead. `disputeUntil` = handover + 24 h while a problem can still be reported (window open, no dispute settled for good). Null: the order is not followed; no line is shown. Anyone else: 404. No amount.

## Acceptance Criteria

- [x] 1. Given N1 paid and handed over 24 h 04 ago, When the job runs, Then nothing moves; Given 24 h 05, Then L5 is booked, the shop has 14 000 F available, revenue is 1 690 F, held 0, with one `ESCROW_RELEASED` line. The same with N2 and L6, an order of before 08-03 (L7), and an order at 0 % (L8).
- [x] 2. Given two jobs at the same time, a job run twice, or an answer lost after the commit, Then each order is released once.
- [x] 3. Given a dispute open at the release time, Then nothing is released; When it is resolved without a refund, Then the next run releases.
- [x] 4. Given a refund agreed by the shop or decided by the owner, before or after the handover, and not booked, Then nothing is released, at any run. Given `refundedBooksXaf` 4 000 and its ledger entry (L9, L12), Then L11 and L13 are booked.
- [x] 5. Given a dispute opened at 24 h 00 exactly, while the job runs, Then the order is not released. Given the job and the opening on the same order at the same instant, Then one waits for the other, and no order is both released and in dispute.
- [x] 6. Given an API whose clock is 3 minutes ahead or behind the database's, Then 1 and 5 hold.
- [x] 7. Given the shop suspended, or its owner's or the reader's account deleted, after the handover, When the time comes, Then the money is released as usual.
- [x] 8. Given an order paid 7 days ago and not handed over, When the job runs three times, Then one journal line, one email per admin, and the order is in the list; nothing is released, then or later. When it is handed over, Then it leaves the list and follows 1.
- [x] 9. Given 500 frozen orders older than a releasable one, When the job runs once, Then that one is released.
- [x] 10. Given an escrow whose held amount is wrong, Then it is not released, the owner is told, and the next orders are.
- [x] 11. Given another reader, another shop or someone signed out, When they call the escrow routes, Then 404 or 401, but a reader on the seller's route gets 403 from the role guard, whatever the ref; the admin's route is 404 for a reader or a seller.
- [x] 12. Given each scenario, When it ends, Then `expectLedger` (08-04) holds.
- [x] 13. Given the pages listed in plan.md at 390 px and 1440 px, in `/fr` and `/en`, Then each state reads its text, with shadcn components only and no horizontal overflow; if the escrow cannot be read, the page shows without the line.

## Edge Cases

- A dispute opened before the handover (« pas reçu ») and still open after it: frozen, as any other.
- A dispute opened by a reader whose account is then deleted: it stays open, 09-04's sweep sends it to the owner, who decides.
- An order cancelled by mistake cannot be here: a paid order is never cancelled before 08-07.
- An email that fails is logged, not sent again later: the list is the lasting alert.
- `ESCROW_RELEASE_HOURS` below 24 stops the API: a dispute would then find its money gone.

## UX

One line on the reader's order page and on the shop's parcel; one sentence and one list in the guichet. Texts in plan.md.

## Out of Scope

Payouts (08-06); refunds, and the owner's « Rembourser » on a late order (08-07); release at the code (08-08); the shop's statements (08-10).
