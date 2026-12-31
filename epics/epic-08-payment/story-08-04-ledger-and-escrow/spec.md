# Story 08-04 — Le grand livre et le séquestre

## User Value

MMGate keeps one balance for everything, so the escrow is ours. Every franc of a paid order is booked *held* for that order. 24 hours after the reader gives the code (owner decision 3), it becomes *available* to the shop, and our fees become revenue. A dispute opened in that time freezes it. An order never handed over is never released: the owner is alerted at 7 days, then it is refunded (08-07). Every balance is a sum of entries with an origin (rule A5); nothing is ever edited.

**Must land first:** 08-01 (paid operations), 08-03 (fees on the order); 09-01 (landed). 09-04 (disputes) before this story runs, or the freeze reads « no dispute » through `disputes/public` once it lands.

## Requirements

- New module `apps/api/src/ledger` with `ledger/public` (`post(tx, { origin, lines })`, `balance(account)`, `orderMoney(orderId)`); `LedgerEntry` (append-only: `id`, `transactionId`, `account` (`PROVIDER_CASH`, `ESCROW_HELD`, `SHOP_AVAILABLE`, `SHOP_PAID_OUT`, `PLATFORM_REVENUE`, `PROVIDER_FEES`, `REFUNDS_PENDING`, `SUSPENSE`), `orderId?`, `storeId?`, `amountXaf` (signed), `originKind`, `originId`, `createdAt`). Each `post` is balanced (Σ = 0, else it throws). No UPDATE or DELETE grant path; a spec proves only `ledger` writes it.
- At `SUCCEEDED` + `markPaid ok` (08-01's job, same transaction): `PROVIDER_CASH +total`, `ESCROW_HELD[order] −…` (double entry: cash in, held liability) — origin the provider operation.
- A late or unmatched success (`orderOutcome` not ok): `PROVIDER_CASH +amount`, `SUSPENSE` (refunded by 08-07).
- Release job (cron lock, every 10 min): orders `HANDED_OVER` (or confirmed by 09-03) for ≥ 24 h (`ESCROW_RELEASE_HOURS`, default 24), no open dispute (`disputes/public.openOn(orderId)`), not yet released → one `EscrowRelease` row (unique per order) and entries: held → `SHOP_AVAILABLE[store]` (`shopShareXaf` of 08-03: books + delivery − shopFee), held → `PLATFORM_REVENUE` (buyerFee + shopFee). After a partial refund (08-07), what remains: the shop's share less the refunded books and plus their part of the shop's fee, and the fees less their refunded parts, all from `refundedFees` (08-03), never prorated here. Journal `ESCROW_RELEASED`. A release is never undone; later money goes through refunds (08-07).
- Dispute freeze: a dispute open at the release time skips the order; when it closes, the next run releases what remains after 08-07's refund.
- Not handed over: an order `PAID`/`ACCEPTED`/`READY_FOR_HANDOVER` 7 days after `paidAt` raises one owner alert (guichet « À traiter » + email, `ORDER_NOT_HANDED_OVER_7D`), never a release; the refund itself is 08-07's.
- `GET /v1/orders/{ref}` and the seller's parcel page gain a money line from `orderMoney`: « Paiement retenu » / « Libéré le … » (no amounts beyond the order's own).

## Acceptance Criteria

- [ ] Given Aïcha's order paid 15 690 F (fees 1 690), When the payment succeeds, Then one balanced transaction books 15 690 held on the order, and `balance` of the order's escrow reads 15 690.
- [ ] Given the order handed over 23 h ago, When the release job runs, Then nothing is released; Given 24 h, Then one `EscrowRelease` exists, Page 237 has 14 000 F available, revenue 1 690 F, held 0, and one `ESCROW_RELEASED` line.
- [ ] Given a dispute open on the order at 24 h, When the job runs, Then nothing is released; When the dispute is resolved without refund, Then the next run releases it.
- [ ] Given an order paid 7 days ago and never handed over, When the job runs, Then the owner gets one alert and nothing is released, ever, by this job.
- [ ] Given two job instances and a double run, When both run, Then each order is released once (unique `EscrowRelease`).
- [ ] Given any `post` whose lines do not sum to 0, When called, Then it throws and nothing is written; and no code path updates or deletes a `LedgerEntry` (spec).
- [ ] Given the reader's and shop's order pages at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then the money line reads « Paiement retenu » or « Libéré le … » with shadcn components only.

## Edge Cases

- An order created before 08-03 is an ordinary order: that story filled its fees (reader 0, shop = its 10 %). 13 000 F of books and 1 000 F of delivery then release 12 700 F to the shop and 1 300 F to revenue.
- A shop that pays a part (13 000 + 1 000, reader's fee 845, shop's fee 845): 13 155 F to the shop, 1 690 F to revenue, 14 845 F held before.
- Clock: 24 h is computed from `handedOverAt` (UTC), the job's next run after it.
- A shop suspended after handover (10-03): release still happens (the books were handed over); payouts may be held by the owner (08-06).

## UX

One line on the order pages; amounts in the reader's and shop's language formats.

## Out of Scope

Payouts (08-06), refunds and debts (08-07), trust option release at the code (08-08), reconciliation (08-09), statements (08-10).
