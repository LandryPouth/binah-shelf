# Story 08-07 — Remboursements, entiers ou partiels

## User Value

When a reader is owed money, they get it back on the number they paid with, without the owner touching an amount: a whole order (a shop cancels, 7 days without handover, a late payment) or only some books (owner decision 9: 1 damaged book of 3), as agreed by the shop or decided by the owner in a dispute (09-04, 09-05). If the shop has already been paid, it owes the amount, deducted from its next payouts, and the reader is refunded once the debt is covered (decision 5).

**Must land first:** 08-06 (a refund is a payout); 09-04 and 09-05 (dispute outcomes with refunded books).

## Requirements

- `Refund` (in `payments`): `orderId`, `cause` (`SHOP_CANCELLED | NOT_HANDED_OVER_7D | DISPUTE_AGREED | DISPUTE_DECIDED | LATE_PAYMENT | DOUBLE_PAYMENT | SHOP_SUSPENDED_PAID | OWNER`), `originId` (dispute, operation, order), `amountXaf`, `status` `PENDING_DEBT | QUEUED | SENT | SUCCEEDED | FAILED | OWNER_DECIDES`, `payoutId?`, `createdAt`; `RefundItem`: `refundId`, `orderItemId`, `quantity`, `amountXaf`. Unique per `(originId, cause)` so a cause refunds once.
- Amounts: whole = what the reader paid (books + delivery + buyer fee); partial = the chosen items' price + their part of the reader's fee, given by `refundedFees` (08-03: cumulative over the order's earlier refunds, so the parts always sum to the stored fees; no other proration), delivery not refunded unless the whole order is (Decisions); never more than paid minus already refunded (CHECK and service guard).
- Sources, each through its public interface: `orders/public` (a paid order cancelled by the shop, 07-05's cancel extended to `PAID`/`ACCEPTED`: whole refund, stock back as 07-05 does); 08-04's 7-day alert → the owner's « Rembourser » (`OWNER` / `NOT_HANDED_OVER_7D`, after a 48 h notice to the shop); `disputes/public` outcomes `REFUND_ALL | REFUND_ITEMS{items}` from the shop's agreement (09-04) or the owner's decision (09-05); 08-01's unmatched successes (`LATE_PAYMENT`, `SHOP_SUSPENDED_PAID`) and money for an order something else had paid (`DOUBLE_PAYMENT`, 08-01's `ALREADY_PAID`) from `SUSPENSE`.
- Ledger: while held, `ESCROW_HELD[order] → REFUNDS_PENDING`; after release, `SHOP_AVAILABLE[store]` (debit of the **shop part**, may go negative) and `PLATFORM_REVENUE` (both fee parts) `→ REFUNDS_PENDING`. The shop part is the refunded books less their part of the shop's fee (whole refund: books + delivery − shopFee): the shop never gives back a fee it paid us; then a `Payout` of kind `REFUND` to the paying number (08-06's sender, outside the 10:00 batch: sent at once).
- Debt (decision 5): when the release happened and the shop's available balance cannot cover the shop part, the refund is `PENDING_DEBT`; each later payout batch first covers pending debts (oldest first); when covered, the refund is queued. The shop reads « À rembourser : 3 000 F » (08-10). A shop with no sale for 30 days and a pending debt → `OWNER_DECIDES`: the owner refunds from revenue (journaled) or closes it with a reason.
- Reader sees « Remboursement de 4 690 F en cours » / « Remboursé le … » on the order; WhatsApp notice. Journal `REFUND_CREATED`, `REFUND_SENT`, `REFUND_FAILED`, `REFUND_OWNER_DECIDED`.

## Acceptance Criteria

- [ ] Given Aïcha's order still held and a dispute agreed by the shop for 1 book of 3 (4 000 F of 13 000), When the refund is created, Then she gets 4 000 F plus her share of the fees (520 F at 13 %), the rest of the escrow stays held (11 170 F), and the release later pays the shop for the 2 other books only (9 000 + 1 000 = 10 000 F, and 1 170 F to revenue). Given the same order with the fees shared (845 + 845), Then she gets 4 260 F, and the shop later 9 415 F.
- [ ] Given an order already released and paid out, When a dispute is decided for the reader on 1 book, Then the shop's available balance goes negative by the shop part, the refund is `PENDING_DEBT`, and when the shop's next earnings cover it, Aïcha is refunded and the shop's payout is reduced.
- [ ] Given a shop cancelling a paid order, When it confirms, Then a whole refund is sent at once and the stock comes back.
- [ ] Given a late payment (08-01 `PAYMENT_UNMATCHED`), When processed, Then the money in `SUSPENSE` is refunded to the payer and the reader reads « Paiement reçu après expiration, remboursé ».
- [ ] Given a second refund request for the same cause and origin, When created, Then 409 and nothing is sent; and no refund ever exceeds what was paid minus already refunded.
- [ ] Given a refund payout failing (403/310), When read, Then the refund is `FAILED`, the money stays in `REFUNDS_PENDING`, and the owner can retry or set another number with a reason.
- [ ] Given a shop with a pending debt and no sale for 30 days, When the job runs, Then the debt is `OWNER_DECIDES` in « À traiter ».
- [ ] Given the reader's order page and the owner's refund screen at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they show the refund state with shadcn components only.

## Edge Cases

- The paying number is no longer valid: `FAILED`, owner decides the number with the reader (journaled, never typed by the reader alone).
- Partial refund then whole refund on the same order: the second is capped to the remainder.
- Three books of 105 F refunded one by one (fee 41 F): 14, 13 and 14 F of fee, never 42 (08-03's R3).
- Refund payout fees: ours (`PROVIDER_FEES`), never deducted from the reader. We pay MMGate twice on a refunded order and keep nothing: about 471 F for 15 690 F, with 2 % to collect and 1 % to pay out (supposed).

- Left by 08-01:
  - its payment reads `REFUND_DUE` (« Paiement reçu, à vous rembourser », no date) until the refund: this story gives the next states, and lets « Remettre dans le panier » back once refunded;
  - `orderOutcome = ALREADY_PAID` (an order something else had paid) is a `DOUBLE_PAYMENT`;
  - the number of a deleted account is masked once nothing is owed: a refund not finished must keep it in clear, and a finished one release it (`closedWhere` in `payments/payer-number.ts`), disputed orders included;
  - the reader's list of orders (`components/orders/orders-list.tsx`) says « En attente de paiement » while the money is received or being checked: it does not read the payment, only the order's page and `/pay` do;
  - a decided dispute says only that the refund is owed (`disputes.thread.decidedRefundLater`, `adminDisputes.decision.noMoney`): replaced by the refund's state;
  - a refund is a `disburse`: it needs 08-06's corrections to `normalise('disburse')` (an IDOPER beside an error code is followed, 500 / 501 is `UNKNOWN`), or a retry refunds twice.

- Left by 08-02: one order has one open operation at a time, so the intent's number is the one that paid. Whether another SIM can pay an Orange code is unknown (MMGate question 15): answered before any automatic refund to an Orange number, or the money could go to somebody else.
- Left by 08-04: no ledger origin closes a refund without paying it (`OWNER_DECIDES` closed with a reason); this story decides its entry and adds the value and its line in the closed list of 08-04 (`story-08-04-ledger-and-escrow/spec.md`, « What each entry may write »), where the accounts and sides of `REFUND_OWED` and `REFUND_SETTLED` are. The database refuses refunds owed above what was received for the order; a refund closed unpaid still counts as owed there: if the order may be refunded again, change that sum too. The share between the shop and our revenue is not checked there: this story proves it. One entry names one order and one shop at most; a line that names an order and no shop counts as that order's shop.
- Left by 08-04, for this story to do:
  - name the order and its shop on every `ESCROW_HELD`, `REFUNDS_PENDING` and `SHOP_AVAILABLE` line, those of `REFUND_SETTLED` included, so that balances by shop stay whole; a `SUSPENSE` line names no shop, as 08-04 booked it;
  - the origin of `REFUND_SETTLED` is the disbursement, not the refund: a refund partly paid then tried again has two;
  - before choosing between queued and `PENDING_DEBT`, lock the shop's row as 08-06 does (after the order's row, never before), then read its balance: a payout cannot take the money in between;
  - lock order of a **first** refund: the order's row → the shop's row → the refund row → 08-14's `queue()` → the ledger. A first queue only writes a new row, which the job cannot hold;
  - lock order of a refund **retry** (`queue` with `retryOf`), `resume` or `cancel`: the disbursement door first, then the order's row and the refund's. 08-14 holds the disbursement while its hook books `REFUND_SETTLED`, which takes the order's row at commit: the order first would deadlock with it;
  - a refund's disbursement books `REFUND_SETTLED` only, never a `PAYOUT_*` entry nor a `PAYOUT_IN_FLIGHT` line (the database refuses the line under another kind);
  - never write a shop's `PAYOUT_QUEUED` and a refund that leaves that shop owing in one database transaction: the payout check sums at commit and refuses the pair, though either one alone, in turn, passes.

## UX

Order page line and timeline step; owner « Argent › Remboursements » (08-09's tab). Board Litige for the outcome text.

## Out of Scope

Returns with shipping back and stock back on return (epic 17); points and sanctions (epic 18).
