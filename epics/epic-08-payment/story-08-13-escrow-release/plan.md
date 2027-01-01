# Plan — Story 08-13

## Implementation Context

Files, API (`apps/api`):
- new `src/payments/{escrow-release.service,escrow-rule,escrow-parts,late-orders.service,escrow.controller,seller-escrow.controller,escrow.dto}.ts` (+ specs); `payments.module.ts`, `public/index.ts`;
- `src/disputes/dispute-outcome.ts` (`openOn`), `public/index.ts`;
- `src/orders/escrow-facts.ts` (08-04's file: status, `handedOverAt`, `paidAt`, amounts, parties);
- `src/identity/public/`: `adminContacts(db)` (address and language of confirmed `ADMIN` accounts); `src/common/mail/messages/{fr,en}.json`;
- `src/admin/escrow.controller.ts`, `admin.module.ts`, `journal-kinds.ts`; `packages/shared/src/audit.ts`;
- `src/common/cron-lock.ts` (`ESCROW_RELEASE: 17`), `common/config/env.ts`, `.env.example`, `roles-coverage.spec.ts`; `.dependency-cruiser.cjs` (`admin` → `payments/public` needs no new rule: check);
- `test/escrow.e2e-spec.ts`, `test/fixtures/ledger-world.ts` (its release term); OpenAPI regenerated.

Web (`apps/web`): `app/[locale]/(reader)/orders/[ref]/page.tsx`, `components/cart/order-view.tsx`, new `components/orders/escrow-line.tsx`; `app/[locale]/(seller)/seller/orders/[ref]/page.tsx`, `components/seller/parcel/parcel-view.tsx`; `app/[locale]/(admin)/admin/{page,orders/page}.tsx`, new `components/admin/orders/late-orders.tsx`; `lib/escrow.ts`, `lib/client-messages.ts`; `messages/{fr,en}.json`.

No migration: 08-04 created every column.

Search anchors: `OrderEscrow`, `DisputeSweeps`, `disputeOrder`, `outcomeOf`, `refundedFees`, `brief.disputes`, `readPaymentOrUnread`, `deliverLater`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: an import of `payments` in `orders` or `disputes`; an amount computed in the web; a payout; a second proration of the fees.

## Design

### The release's transaction

`Order` (`FOR UPDATE`) → `databaseNow` → status and time → disputes → `OrderEscrow` (update only if still open) → `Ledger.post` (origin `ESCROW_RELEASE`, the order) → journal → commit. Three guards for « once »: the cron lock, the conditional update under the order's lock, the unique origin.

| At the same time | Who waits | Result |
|---|---|---|
| Dispute opening | It reads the order `FOR SHARE`; the release holds it `FOR UPDATE` | Opening first: the release reads the dispute, stops. Release first: only past 24 h 05, when the opening is refused |
| Shop's answer, « résolu », refund agreed | They read the order `FOR SHARE` | One after the other |
| Owner's decision, escalation | They lock the dispute, not the order | The release sees the dispute open, or settled. Open or refund: held. No refund: released, now or at the next run |
| Handover | order `FOR UPDATE` | The release reads the new status; its time has not come |
| Suspension of the shop | The ledger's foreign key waits for the shop's row | Released after it. No cycle: a suspension locks no order |
| Settlement | order `FOR UPDATE` | A second success (`ALREADY_PAID`) goes to `SUSPENSE`; the escrow does not change |
| 08-07's refund | order `FOR UPDATE` first, then `OrderEscrow` | Same order: refund then release of the rest, or refund refused as « closed » (08-07) |

**The margin of 5 minutes.** 09-04 accepts a dispute up to 24 h 00 included, reads the time on the API's clock at the start of the call, then may wait for a lock. The release reads the database's clock. The margin covers the wait and a clock gap; without it a dispute could be accepted on money just released. The page still says 24 h: the money is there within about 15 minutes of it.

A crash at any step leaves the order held and whole; the next run takes it again. An alert crashed between its commit and its email loses the email only.

### `escrowParts(order, refundedBooksXaf)`

The parts already refunded are `refundedFees(order, 0, refundedBooksXaf)`: it counts on the running total, so one call gives the sum of all earlier refunds. Shop = books kept + delivery − (shop's fee − its refunded part). Revenue = both fees less their refunded parts. Expected in escrow = shop + revenue. Unit test: L5 to L8, L11, L13, then 500 random orders and splits where refunds + parts = what the reader paid.

### Which refunds hold the money

One refund per order at most comes from a dispute (09-04, `SETTLED_FOR_GOOD`), so « a refund outcome and `refundBookedAt` null » is exact. Until 08-07 lands, such an order stays held: safe, and visible in the page's text.

## Decisions

« Assumption (owner absent) » on 31/12/2026.

- A refund owed freezes the whole order, not only its books: the shop gets the rest as soon as the refund is booked, minutes later once 08-07 is there.
- The email goes to every `ADMIN` account with a confirmed address: no address of the owner exists in the settings, and a new variable would be one more to forget.
- At most one email per order; the list is what lasts.
- The routes give no amount: each page already shows its own (total, « Pour vous »).
- Two routes in `payments`, one more read per page: `orders` may not import `payments`.
- Late orders sit in « Commandes », not in a new tab: « Argent » is 08-09's.
- The job is not scheduled in tests, as the payment poll.

What differs from the plan of 31/12, found on the code of 08-04 and 08-05 (01/01/2027):

- **Journal code.** `ORDER_NOT_HANDED_OVER_7D` cannot be written: the database's check `AuditEntry_action_code` takes capitals and `_` only. The code is `ORDER_NOT_HANDED_OVER_SEVEN_DAYS`, with the labels of « Screens »; no migration.
- `orders/escrow-facts.ts` already existed (08-04): extended. `openOn` (`disputes/public`) and `adminContacts` (`identity/public`) were added. Cron key 17 was free.
- `OwnerDisputes.decide` and the escalation lock the dispute's row, not the order's: the release reads the open disputes **first**, then the outcomes, so a decision committing between the two is seen by one of them.
- The scan pages by `(heldAt, orderId)`, 100 at a time; each order is its own transaction, `Order` locked first (08-04's order), then `OrderEscrow`, then the ledger.
- Release lines all name the order (the two money lines the shop too, our revenue the order alone), for 08-10's statements; a part of 0 F has no line.
- A mismatch is reported once per run (`ESCROW_MISMATCH`, every order logged). Nothing held and nothing expected: neither released nor reported (08-07 closes such an order).
- `ESCROW_RELEASE_HOURS` is a whole number from 24 to 720. `ESCROW_RELEASE_ENABLED=false` stops the releases only: the 7-day alert goes on.
- The admin desk imports `LateOrdersModule`, controller-free, not `PaymentsModule` (rule C3 counts every module the admin space imports as admin).
- The list is capped at 100 rows, the oldest first, with the total; past it, one more line « Et N autres, plus récentes. » (not in « Screens »).
- A seller's route follows the parcel page: an order not paid is a 404. A reader gets 403 from the seller's role guard, whatever the ref; the admin's route is a 404 to anyone else, signed out included (story 10-07).
- Dates that stand alone carry their year (« le 17 déc. 2026. »): the short day ends with a full stop, which doubled the sentence's. « jusqu’au {date} à {time} » keeps the short day.

## Screens

390 px and 1440 px, `/fr` and `/en`.

| Screen | State | fr | en |
|---|---|---|---|
| Reader's order, under the total | held, before the handover | Votre paiement est gardé jusqu’à la remise. | Your payment is held until the handover. |
| | held, after | Votre paiement est gardé jusqu’au {date} à {time}. D’ici là, vous pouvez signaler un souci. | Your payment is held until {date} at {time}. Until then, you can report a problem. |
| | dispute open | Votre paiement est gardé pendant le litige. | Your payment is held during the dispute. |
| | refund owed | Votre paiement est gardé : un remboursement vous est dû. | Your payment is held: a refund is due to you. |
| | released | Paiement versé au compte de la boutique le {date}. | Payment credited to the bookshop on {date}. |
| Shop's parcel, « L’argent », under « Pour vous » | held, before | Gardé par Binah Shelf jusqu’à la remise. | Held by Binah Shelf until the handover. |
| | held, after | Disponible à partir du {date} à {time}, sauf litige. | Available from {date} at {time}, unless there is a dispute. |
| | dispute open | Gardé pendant le litige. | Held during the dispute. |
| | refund owed | Gardé : un remboursement est dû au lecteur. | Held: a refund is due to the reader. |
| | released | Disponible depuis le {date}. | Available since {date}. |
| Guichet, « À traiter » | N ≥ 1 | {count} commande(s) payée(s), pas encore remise(s) après 7 jours | {count} paid order(s) not handed over after 7 days |
| Guichet, « Commandes » | list, title | Payées, pas encore remises | Paid, not handed over yet |
| | lead | L’argent reste gardé. Rien n’est versé ni remboursé tout seul. | The money stays held. Nothing is paid out or refunded on its own. |
| | row | Payée le {date} · {amount} gardés · Litige ouvert | Paid on {date} · {amount} held · Dispute open |
| | none | (no section) | |
| Email | subject | Commandes payées, pas encore remises : {count} | Paid orders not handed over yet: {count} |
| Journal | `ESCROW_RELEASED` | Argent libéré pour la boutique | Money released to the bookshop |
| | `ORDER_NOT_HANDED_OVER_7D` | Commande non remise après 7 jours | Order not handed over after 7 days |

Counts use the catalogue's plural form. Both journal kinds are `payments`. `REFUNDED` has no text here: 08-07 brings it. The text « Paiement versé au compte de la boutique » does not say the shop was paid by Mobile Money: that is 08-06.

## Security Questions (for the STRICT review)

- Can an order be released twice, during a dispute, while a refund is owed, or without a handover?
- Can a dispute be accepted on money already released?
- Can a route tell a stranger that an order exists, or give the shop the reader's amounts?

## Test Plan

Unit: `escrow-parts`, `escrow-rule` (table: status, time just before and just after, dispute, refund). e2e: 1 to 12, times written on the row (`handedOverAt`), races with a transaction held open; for 6, a clock given to the dispute's opening. Break on purpose: the margin at 0 (5 must fail), the refund hold, the conditional update. Web: 13, each state. Browser (`cdt`): pay with the simulated provider, hand over, move `handedOverAt` back by SQL, run the job.

## Acceptance Traceability

Names after `::` are the start of the test's title.

1. `apps/api/test/escrow.e2e-spec.ts`::AC 1 (three tests: 24 h 04 / 24 h 05 and L5; L6 to L8; never handed over); `apps/api/src/payments/escrow-parts.spec.ts`, `escrow-rule.spec.ts`.
2. `apps/api/test/escrow.e2e-spec.ts`::AC 2 (two jobs in the database at once; two instances; the answer lost after the commit).
3. `apps/api/test/escrow.e2e-spec.ts`::AC 3 (open, answered, escalated, then settled; a dispute opened before the handover).
4. `apps/api/test/escrow.e2e-spec.ts`::AC 4 (not booked, at any run; L11 and L13 once booked); `::the disputes are read before their refunds`.
5. `apps/api/test/escrow.e2e-spec.ts`::AC 5 (at 24 h 00 exactly; the opening first; the release first).
6. `apps/api/test/escrow.e2e-spec.ts`::AC 6 (API clock ahead and behind; a dispute accepted by a late API still finds its money).
7. `apps/api/test/escrow.e2e-spec.ts`::AC 7.
8. `apps/api/test/escrow.e2e-spec.ts`::AC 8 (the alert, once, and the list; a failed email; releases switched off); `apps/web/__tests__/admin-late-orders.test.tsx`.
9. `apps/api/test/escrow.e2e-spec.ts`::AC 9.
10. `apps/api/test/escrow.e2e-spec.ts`::AC 10 (held more and less than expected; one order failing).
11. `apps/api/test/escrow.e2e-spec.ts`::AC 11 (three tests); `apps/api/src/roles-coverage.spec.ts`.
12. `apps/api/test/escrow.e2e-spec.ts`: `expectLedger` after each test, on its orders (`apps/api/test/fixtures/ledger-world.ts`).
13. `apps/web/__tests__/order-escrow.test.tsx`, `admin-late-orders.test.tsx`; the browser check in `tasks.md` « Result ».

Edge: `ESCROW_RELEASE_HOURS` below 24 stops the API: `apps/api/src/payments/payments.boot.spec.ts`, `escrow-rule.spec.ts`.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert: no migration. The money still held stays held, the money released stays released, and the ledger stays right. To stop releases without a revert: `ESCROW_RELEASE_ENABLED=false`, restart.
