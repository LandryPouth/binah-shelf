# Story 08-06 — Les versements de 10 h

## User Value

Every morning at 10:00, each shop with at least 500 F available receives one Mobile Money payout to its verified number (owner decision 6). A shop owing money after a refund (decision 5) sees it deducted before anything is paid. MMGate's modem limits, ceiling and balance errors never lose money: the payout is retried or held, and the owner is told.

**Must land first:** 08-04 (available balances), 08-05 (verified numbers).

## Requirements

- `Payout` outbox (in `payments`): `storeId`, `amountXaf`, `kind` (`SHOP` | `REFUND` for 08-07), `status` `QUEUED → SENDING → SENT → SUCCEEDED | FAILED | HELD`, `operations` (one or more `ProviderOperation` of kind `DISBURSE`, written `SENDING` before each call), `scheduledFor`, `attempts`, `lastError`.
- Batch job at 10:00 Africa/Douala (cron lock; `PAYOUT_HOUR`, default 10): for each store with an active payout number and `SHOP_AVAILABLE ≥ 500` (`PAYOUT_MIN_XAF`): one `Payout` of the whole available amount; entries `SHOP_AVAILABLE → REFUNDS_PENDING`-style transit account `PAYOUT_IN_FLIGHT` at queueing; `→ PROVIDER_CASH` on 400 (`PAYOUT_SETTLED`; what a shop was paid is the sum of those lines); reversed on failure (`PAYOUT_RETURNED`). Below 500 F, or no number: nothing, the shop reads why (08-10).
- A negative `SHOP_AVAILABLE` (debt, 08-07) is netted by construction (the balance is the sum); no payout while it is ≤ 500.
- Disbursement results (08-01's `normalise`): `accepted` → poll as 08-01; `modem_liquidity{max}` (311) → split into operations of at most `max`, or re-queue in 30 min, max 6 tries a day, then `HELD` + owner alert; `ceiling` (305) / `balance` (307) → stop the whole batch, `HELD` for all, owner alert « Plafond MMGate atteint » / « Solde MMGate insuffisant »; `bad_number` (310) → `FAILED`, number marked `NEEDS_OWNER`, shop told; `duplicate` (600) → re-queue 10 min, never auto-confirmed; `unknown` → `UNKNOWN`, resolved by 08-09, never resent.
- Guard: before the batch, `GET /v2/balance` ≥ the batch total, else the batch is held and the owner alerted.
- Owner: « Relancer » on a `HELD` or `FAILED` payout (re-queues the same `Payout`, journaled); a shop can be put on « Versements suspendus » (10-03's suspension does it automatically) — its money stays available.
- WhatsApp « Versement envoyé : 14 000 F vers 6•• •• •4 32 » to the shop; journal `PAYOUT_SENT`, `PAYOUT_FAILED`, `PAYOUT_HELD`, `PAYOUT_RETRIED`.

## Acceptance Criteria

- [ ] Given Page 237 with 14 000 F available and a verified number, When the 10:00 batch runs, Then one payout of 14 000 F is sent, and on 400 its available balance is 0 and paid out 14 000, with one WhatsApp notice.
- [ ] Given a shop with 400 F available, or without a verified number, When the batch runs, Then no payout is created.
- [ ] Given a 311 with capacity 5 000 for 14 000 F, When sent, Then three operations (5 000, 5 000, 4 000) are created, each written before its call, and the payout succeeds when all three do.
- [ ] Given a 305 or a 307, When the batch meets it, Then every remaining payout is `HELD`, money stays available, and the owner gets one alert.
- [ ] Given a failure (403 or 310), When read, Then the in-flight entries are reversed, the money is available again, and the payout is `FAILED` with the reason.
- [ ] Given a shop owing 3 000 F after a refund and 10 000 F earned since, When the batch runs, Then the payout is 7 000 F.
- [ ] Given two batch instances, When both start at 10:00, Then each shop is paid once.
- [ ] Given the owner's « Relancer » on a held payout, When used, Then it is re-queued once and journaled; a reader or shop calling it gets 403.

## Edge Cases

- A batch spanning a release: amounts are read in one snapshot transaction at batch start.
- A shop suspended (10-03): its payouts are held, money kept available; the owner decides.
- Same amount to the same shop two days in a row: no 600 in practice (daily); if it comes, re-queued.

- Left by 08-05, the contract of `payoutNumberReady(tx, storeId)` (`payments/public`), the only way to read the number to pay:
  - call it inside a transaction (the bare client is refused), as its first statement, before any row lock: the account's deletion takes the shop's lock, then the `User` row, then payment rows, so a transaction already holding one of them may deadlock;
  - one shop per transaction, or several shops in a fixed order;
  - READ COMMITTED only (it throws otherwise); record the payout in that same transaction and commit soon, with no provider call in it: the shop's writes and its suspension wait;
  - null means « pay nothing »: no number, one not yet due or blocked, or a shop not approved.

- Left by 08-01, to change before the first payout:
  - `PaymentPoller.claim` and `OperationBook.giveUpStaleSending` do not filter on `kind`: a `DISBURSE` would be settled as a collection;
  - `ProviderOperation.intentId` is not nullable: a payout has no `PaymentIntent`;
  - `normalise('disburse')` drops an IDOPER beside an error code and reads 500 / 501 as final (`auth`): follow the first, `UNKNOWN` for the second, as collections do, or a retry pays twice.
- Left by 08-04, held by the database: the three entries of a payout (`PAYOUT_QUEUED`, `PAYOUT_SETTLED`, `PAYOUT_RETURNED`) carry the same origin, its disbursement; their accounts and sides are in the closed list of 08-04 (`story-08-04-ledger-and-escrow/spec.md`, « What each entry may write ») (MMGate's fee on a payout is 08-09's entry, not a line of it); « settled » and « returned » together never take more than « queued » put in flight for that shop; a `PAYOUT_QUEUED` never takes `SHOP_AVAILABLE` below 0; one entry names one shop and one order at most; the ledger is written under READ COMMITTED only.
- Left by 08-04, for this story to do:
  - **each queue, a retry included**, in one READ COMMITTED transaction, in this order: the shop's row (`SELECT 1 FROM "Store" WHERE "id" = … FOR NO KEY UPDATE`) → `balanceOf(SHOP_AVAILABLE, { storeId })` → 08-14's `queue()` → the payout row → the ledger. `queue()` comes before any payout row is locked or written (08-14: its doors are called before the caller's own rows), so the payout's id, its `originId`, is chosen before. A first queue takes no more than the balance. A retry (`retryOf`) asks exactly the unpaid part (08-14, `BAD_RETRY` otherwise): refuse it when the balance is below that part. What a failed payout returned is available again and may already have left with the next batch: queued again without this check, it is paid twice. The database refuses it, as the last guard;
  - « Relancer » on a held payout (`resume`) and « Annuler » (`cancel`): the door first, then the payout's rows, or it crosses the job, which holds the disbursement while it writes them;
  - a suspended shop's payout is stopped by the hook's `maySend` answering no, never by the suspension locking payout or disbursement rows: the job holds the disbursement while its ledger entry shares the shop's row (foreign key), and a suspension holds that row `FOR UPDATE`, so the two would deadlock. For the same reason the hook neither locks nor updates the shop's row;
  - the « one snapshot transaction at batch start » (Edge Cases) only reads: nothing is queued in it;
  - one disbursement is 500 000 F at most (08-14), and 08-14 allows one per `(kind, originId)` beside its retries: a larger balance queues 500 000 F and leaves the rest available (08-14's plan), or takes several `Payout` rows, one disbursement each, each with its own three entries;
  - a payout that fails after a part was paid books both, in one transaction: `PAYOUT_SETTLED` for the paid part, `PAYOUT_RETURNED` for the unpaid one.

## UX

Owner: payouts list in « Argent » (08-09 view) with « Relancer »; shop: lines in « Relevés » (08-10). WhatsApp template per language.

## Out of Scope

Immediate payouts; bank payouts; the trust option's release (08-08).
