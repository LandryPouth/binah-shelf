# Plan — Story 08-13

## Implementation Context

Files, API (`apps/api`):
- review rounds 1 and 2: `escrow-view.service.ts` reads `settledForGood` and `handoverWindowEnd` (`disputes/public`), `notHandedOverWhere` (`orders/public`) serves the count;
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

### Contract for 08-07

- **A refund of everything that also gives back the delivery** leaves 0 F held, while `escrowParts` still expects the delivery fee for the shop: 08-07 closes the escrow as `REFUNDED` (`closedAt`, `closedAs`) in the same transaction as its booking. Left open, the job reads `MISMATCH` at every run and tells the owner each time.
- **« Pour vous »** on the shop's parcel (`parcel-view.tsx`) still shows the full payout after a partial refund: 08-07 shows what is really due (`escrowParts(order, refundedBooksXaf).shopXaf`).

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
- Review round 1. The view answers only what holds now: `disputeUntil` (handover + 24 h, `disputes`' own window, on the API's clock that judges an opening; null once past or settled for good) is apart from `releasesFrom` (handover + `ESCROW_RELEASE_HOURS`, null once past, on the database's clock).
- Two states more than the five of 31/12: `RELEASING` (its time has passed and the job takes it) and `HELD_STOPPED` (handed over, but releases are off, the amount held is not the expected one, or, since round 2, its time passed more than 1 h ago: no date). The spec says nothing is released in either case and promises no retry date, so the line says only that the money is held. An order not handed over stays `HELD`, « jusqu’à la remise », true in every case.
- Review round 2. Past its time by more than 1 h (`RELEASE_OVERDUE_MS`) the view says `HELD_STOPPED`: a release that fails at every run is no longer « under way »; `ESCROW_RELEASE_FAILED` reports it. An order freed after that hour (« résolu », a refund booked) reads « gardé » until the next run, 10 minutes at most.
- The desk's home reads `GET /v1/admin/escrow/late/count` (two queries); « Commandes » keeps the list. A failed read of either shows the page without it.
- A seller's route follows the parcel page: an order not paid is a 404. A reader gets 403 from the seller's role guard, whatever the ref; the admin's route is a 404 to anyone else, signed out included (story 10-07).
- Dates that stand alone carry their year (« le 17 déc. 2026. »): the short day ends with a full stop, which doubled the sentence's. « jusqu’au {date} à {time} » keeps the short day.

## Screens

390 px and 1440 px, `/fr` and `/en`.

| Screen | State | fr | en |
|---|---|---|---|
| Reader's order, under the total | held, before the handover | Votre paiement est gardé jusqu’à la remise. | Your payment is held until the handover. |
| | held, after | Votre paiement est gardé jusqu’au {date} à {time}. D’ici là, vous pouvez signaler un souci. | Your payment is held until {date} at {time}. Until then, you can report a problem. |
| | held, after, no report to offer | Votre paiement est gardé jusqu’au {date} à {time}. | Your payment is held until {date} at {time}. |
| | release later than the dispute window | … jusqu’au {date} à {time}. Vous pouvez signaler un souci jusqu’au {date} à {time}. | … until {date} at {time}. You can report a problem until {date} at {time}. |
| | its time passed | Votre paiement est en cours de versement à la boutique. | Your payment is on its way to the bookshop. |
| | releases off or wrong amount, after the handover | Votre paiement est gardé. (+ « Vous pouvez signaler un souci jusqu’au … » while the window is open) | Your payment is held. (+ the same) |
| | dispute open | Votre paiement est gardé pendant le litige. | Your payment is held during the dispute. |
| | refund owed | Votre paiement est gardé : un remboursement vous est dû. | Your payment is held: a refund is due to you. |
| | released | Paiement versé au compte de la boutique le {date}. | Payment credited to the bookshop on {date}. |
| Shop's parcel, « L’argent », under « Pour vous » | held, before | Gardé par Binah Shelf jusqu’à la remise. | Held by Binah Shelf until the handover. |
| | held, after | Disponible à partir du {date} à {time}, sauf litige. | Available from {date} at {time}, unless there is a dispute. |
| | its time passed | En cours de versement. | On its way to you. |
| | releases off or wrong amount, after the handover | Gardé par Binah Shelf. | Held by Binah Shelf. |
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

Review round 1, in `apps/api/test/escrow.e2e-spec.ts`: `::with ESCROW_RELEASE_HOURS at 48` (P2-1, P2-4), `::once a dispute is settled for good` (P2-2), `::past its time the view says` (P3-3), `::two orders held at the same instant` (P3-1), AC 8 and AC 11 (P3-2, the count route). P2-3 and P3-2 on the web: `apps/web/__tests__/admin-late-orders.test.tsx`.

Edge: `ESCROW_RELEASE_HOURS` below 24 stops the API: `apps/api/src/payments/payments.boot.spec.ts`, `escrow-rule.spec.ts`.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert: no migration. The money still held stays held, the money released stays released, and the ledger stays right. To stop releases without a revert: `ESCROW_RELEASE_ENABLED=false`, restart.

## Review findings

### Round 1 — PASS

Story base `8c32aa8a`, head `49a23f30`. Four P2, some P3.

- [x] P2-1 With `ESCROW_RELEASE_HOURS` above 24 the reader is told a problem can be reported until handover + N h, while the dispute window is 24 h. Fixed: the view gives `disputeUntil` apart from `releasesFrom`; two times in the line when they differ.
- [x] P2-2 The same sentence shows after a dispute already decided, when an opening answers `DISPUTE_ALREADY_SETTLED`. Fixed: `settledForGood` (`disputes/public`); `disputeUntil` is then null and the line has no report sentence.
- [x] P2-3 A failed read of `/v1/admin/escrow/late` takes down the desk's home and « Commandes ». Fixed: both show without the sentence or list; a refused access still gives no page.
- [x] P2-4 The job's use of `ESCROW_RELEASE_HOURS` is untested (`hours: 24` stays green). Fixed: an e2e at 48 h, job and view; red with `hours: 24`.
- [x] P3-1 The tie-break of the scan's page cursor is untested. Fixed: two orders held at one instant across a page; red without the tie-break.
- [x] P3-2 The desk's home reads the whole late list (up to 200 more queries) to show a count. Fixed: `GET /v1/admin/escrow/late/count`, two queries.
- [x] P3-3 Past `releasesFrom` the line shows a past time; releases off or a wrong amount still promise a time. Fixed: states `RELEASING` and `HELD_STOPPED` (see Decisions).
- [~] P3-4 `DisputesService` is exported by `disputes/public` for the e2e only. Set aside: a test importing the service file fails `lint:deps` (`disputes-public-only`, which covers `apps/api/test`), tried.
- [x] P3-5 The contract for 08-07 says nothing of a refund of everything with delivery, nor of « Pour vous » after a partial refund. Fixed: « Contract for 08-07 » under Design.

### Round 2 — FAIL (Opus, full diff at 906778f8, 01/01/2027)

One P2 (a flaky test), no defect in how money is released.

- [x] P2-1 `apps/api/test/escrow.e2e-spec.ts` AC 10 fails about 3 times in 8: it expects the single `ESCROW_MISMATCH` report to carry the operation of `more`, but the job reports the first in `(heldAt, orderId)` order and payments are settled by parallel workers; on failure the two altered orders are never restored and the next test breaks. Fix: distinct `heldAt` before the run, amounts restored in a `finally`, same assertions.
- [x] P3-1 A release that fails at every run reads « en cours de versement » for ever. Fix: `HELD_STOPPED` once `releasesFrom` is more than 1 h past; unit and e2e test, red first.
- [x] P3-2 The late count loads the ids of every late order, pre-ledger ones included. Fix: count through the open escrows with a relation filter.
- [x] P3-3 AC 11 of spec.md says « 404 or 401 »: a reader on the seller's route gets 403 from the role guard, whatever the ref. Fix: say so.
- [~] P3-4 `DisputesService` exported by `disputes/public` for the e2e only: stays set aside, with the reviewer's agreement.

### Round 3 — PASS (Opus, merge and both money stories together)

Three P3.

- [x] P3-1 The release job runs every 10 min and `SentryErrorReporter` sends the same failure once per 15 min (08-14), so every other `ESCROW_MISMATCH`, and a repeated `ESCROW_RELEASE_FAILED`, is not sent, against « told once per run » (spec.md). Fixed: both codes in `NEVER_HELD_BACK`; unit test with the real reporter and 10 min steps, red first (6 sent of 12); `ESCROW_` named in the Sentry rule « L'argent qui sort ».
- [x] P3-2 The runbook's list of jobs has no 15, 16 or 17 and nothing says what to do for the two codes. Fixed: the three jobs and « Le séquestre n'est pas libéré » in `docs/ops/runbook.md`.
- [x] P3-3 The restore procedure stops payouts, not releases: a dispute opened since the backup is lost and its money would be released. Fixed: `docs/ops/backups.md` sets `ESCROW_RELEASE_ENABLED=false` before a restore (or a return to a past instant), until those disputes are checked.

## Merge of origin/develop

01/01/2027, `12d0bd7f` (08-14, PR #185, and 15-14, PR #186) merged into `a18d1f59`. Seven conflicts, each two additions at the same place: both sides kept, nothing dropped.

| File | Resolution |
|---|---|
| `apps/api/src/admin/journal-kinds.ts` | `ESCROW_RELEASED`, `ORDER_NOT_HANDED_OVER_SEVEN_DAYS` then `MONEY_OUT_STOPPED`, `MONEY_OUT_RESTARTED` |
| `apps/api/src/common/cron-lock.ts` | `ESCROW_RELEASE: 17` then `DISBURSEMENTS: 18`; the comment above now reserves 19 to 22 |
| `apps/api/src/payments/payments.module.ts` | the providers of both: `EscrowRelease`, `EscrowViews`, then 08-14's four disbursement ones |
| `apps/web/messages/fr.json`, `en.json` | the journal labels of both |
| `docs/launch-checklist.md` | both stories' items, then rewritten by `node scripts/launch-checklist.mjs` |
| `packages/shared/src/audit.ts` | the four journal codes of both |

Generated again on the merged tree (`pnpm install --offline --frozen-lockfile`, `prisma generate`, `generate:api`): no difference from the files as git merged them.

Runs on the merged tree, targeted only (no full suite, no `verify`):

- e2e on `binah_s0813f2_test`: escrow, disputes, disputes-admin, the four `disbursements*`, privileged-routes, roles: 9 files, 217 of 217.
- unit: API `src/payments`, `src/disputes`, `src/orders`, `src/admin`, roles coverage (`CI=true`): 45 files, 624 of 624; web, the touched and neighbouring files: 19 files, 263 of 263.
- `typecheck` and `lint` (API, web, shared, openapi-client; no error), `CI=true lint:deps`, `launch-checklist --check`.
