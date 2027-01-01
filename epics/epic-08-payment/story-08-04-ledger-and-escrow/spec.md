# Story 08-04 — Le grand livre

## User Value

MMGate keeps one balance for everything, so the escrow is ours. From this story on, every franc MMGate confirms is written in our own ledger, in the same transaction as the payment: held for its order, or set aside when it paid nothing. The database itself refuses to change or delete a line, or to keep an entry that does not balance. Nothing new shows on a page. Payouts, refunds, the reconciliation and the shop's statements can then be built at the same time on one base.

The release after 24 h, the freeze by a dispute, the 7-day alert and the line on the order pages are 08-13 (split on 31/12/2026).

**Must land first:** 08-03.

## Requirements

- New module `apps/api/src/ledger`, a leaf (`prisma` only). It alone writes its two tables:
  - `LedgerTransaction`: `id`, `originKind`, `originId`, `lineCount`, `createdAt`. Unique on `(originKind, originId)`.
  - `LedgerEntry`: `id`, `transactionId`, `account`, `amountXaf` (signed), `orderId?`, `storeId?`.
- **Sign: a debit is positive, a credit is negative.** Callers never write a sign: they say `debit` or `credit` with a positive amount. `balanceOf` answers each account on its natural side, so money held reads +15 690 and a shop's debt reads negative.
- `ledger/public`: `LedgerModule`, `Ledger.post(tx, { origin, lines })`, `balanceOf(db, account, { orderId?, storeId? })`, `totals(db)` (one figure per account), the line helpers and the two enums. No function updates or deletes.
- `post` only runs in the caller's transaction. It refuses, before writing, lines that do not sum to 0, fewer than two lines, or an amount that is not a whole number above 0. The same origin with the same lines writes nothing and answers `already`. The same origin with other lines throws.
- **The database enforces, whoever writes:**
  - no UPDATE, DELETE or TRUNCATE on either table (triggers);
  - at commit, each transaction has exactly `lineCount` lines (2 or more) and they sum to 0 (deferred constraint triggers): a line added later to an old transaction is refused too;
  - at commit, the money held, set aside or to be refunded for one order is never below 0;
  - each line has the order or the shop its account needs, and an amount other than 0 (CHECKs);
  - a line, or an `OrderEscrow` row, naming an order and a shop names that order's shop (composite foreign keys to `Order`), and the lines of one transaction name one order at most and one shop at most, a line without a shop counting as its order's;
  - at commit, the money in flight for one payout (`PAYOUT_IN_FLIGHT` under one origin, its disbursement) is never below 0: what was confirmed cannot be returned too;
  - at commit, a `PAYOUT_QUEUED` never takes `SHOP_AVAILABLE` below 0, two at once included; a refund may (the shop's debt);
  - each line is in the closed list of « What each entry may write »: for its origin's kind, an account it may touch, on the side it may touch it;
  - at commit, an order is released once: the origin of an `ESCROW_RELEASE` is the order whose money it takes;
  - at commit, the refunds owed for one order never add up to more than what was received for it, two at once included;
  - the ledger is written under READ COMMITTED only: under any other level those sums could read an old snapshot;
  - an order's two fees are its two rates on its books, half up: `buyerFeeXaf + shopFeeXaf = (booksXaf × (commissionRateBps + providerFeeBps) + 5 000) / 10 000`, in integers (CHECK `Order_fees_match_rates`, added by the money review of 08-03: the release and the refunds pay from these columns).
- `OrderEscrow` (in `payments`), one row per order whose payment is held: `orderId` (key), `storeId`, `operationId` (unique), `heldAt`, `refundedBooksXaf` (0), `refundBookedAt?`, `closedAt?`, `closedAs?` (`RELEASED`, `REFUNDED`), `lateAlertAt?`. It is a work list, never a balance: no amount held is stored. This story writes the first four columns; 08-13 and 08-07 write the others.
- Booking, in the transaction where `PaymentSettlement` writes `SUCCEEDED`, after `markPaidIn`:
  - outcome `PAID`: cash in, held for the order, and its `OrderEscrow` row;
  - any other outcome (`ALREADY_PAID`, `EXPIRED`, `RELEASED`, `PAYMENT_EXPIRED`, `CANCELLED`, `SHOP_SUSPENDED`): cash in, `SUSPENSE` for the order, no escrow row (08-07 refunds it).
- The amount booked is the one we asked for (`PaymentIntent.amountXaf`): MMGate's status answer gives none.
- The migration books nothing for payments received before it. For such an order, the ledger has no line and no `OrderEscrow` row, which means « not followed », never « 0 F ».

## Accounts

| Account | Natural side | Needs | Used by |
|---|---|---|---|
| `PROVIDER_CASH` | debit | — | our MMGate balance, as we count it |
| `ESCROW_HELD` | credit | order, shop | 08-04, 08-13, 08-07 |
| `SUSPENSE` | credit | order | 08-04, 08-07 |
| `SHOP_AVAILABLE` | credit | shop | 08-13, 08-06; negative = the shop's debt |
| `PAYOUT_IN_FLIGHT` | credit | shop | 08-06 |
| `REFUNDS_PENDING` | credit | order | 08-07 |
| `PLATFORM_REVENUE` | credit | — | 08-13 |
| `PROVIDER_FEES` | debit | — | 08-09 |
| `OWNER_WITHDRAWN` | debit | — | 08-09 |

Origins, one for each movement the planned stories describe: `COLLECTION` (the operation), `ESCROW_RELEASE` (the order), `PAYOUT_QUEUED`, `PAYOUT_SETTLED`, `PAYOUT_RETURNED` (the disbursement), `REFUND_OWED` (the refund), `REFUND_SETTLED` (the disbursement: a refund partly paid then tried again has two), `PROVIDER_FEE`, `OWNER_WITHDRAWAL` (the owner's entry). Some movements have none, their shape not being decided. The database refuses every entry for them; the story that needs one adds its value and its line in the closed list, as said under that list:

- 08-09, an orphan success (an IDOPER we never sent): it has no order, and `SUSPENSE` needs one;
- 08-09, MMGate sent another amount than the one asked (50 000 F for 14 000 F): the difference;
- 08-09, a part MMGate did pay after a cancel had returned it: `PAYOUT_SETTLED` after `PAYOUT_RETURNED` is refused;
- 08-09, the correction of any other wrong entry (a fee or a withdrawal is answered by its reverse);
- 08-15, a shop's debt paid by the owner rather than by the shop's next payouts;
- 08-07, a refund closed without being paid.

## What each entry may write

The closed list, held by the database: for each origin, the accounts an entry touches and on which side. Any other kind, account or side is refused, a value added later to an enum included. This is the one place it is written; 08-06, 08-07, 08-09 and 08-13 point here.

| Origin (its id) | Debit | Credit | Written by |
|---|---|---|---|
| `COLLECTION` (the operation) | `PROVIDER_CASH` | `ESCROW_HELD`, `SUSPENSE` | 08-04 |
| `ESCROW_RELEASE` (the order) | `ESCROW_HELD` | `SHOP_AVAILABLE`, `PLATFORM_REVENUE` | 08-13 |
| `PAYOUT_QUEUED` (the disbursement) | `SHOP_AVAILABLE` | `PAYOUT_IN_FLIGHT` | 08-06 |
| `PAYOUT_SETTLED` (the disbursement) | `PAYOUT_IN_FLIGHT` | `PROVIDER_CASH` | 08-06 |
| `PAYOUT_RETURNED` (the disbursement) | `PAYOUT_IN_FLIGHT` | `SHOP_AVAILABLE` | 08-06 |
| `REFUND_OWED` (the refund) | `ESCROW_HELD`, `SUSPENSE`, `SHOP_AVAILABLE`, `PLATFORM_REVENUE` | `REFUNDS_PENDING` | 08-07 |
| `REFUND_SETTLED` (the disbursement) | `REFUNDS_PENDING` | `PROVIDER_CASH` | 08-07 |
| `PROVIDER_FEE` (the owner's entry) | `PROVIDER_FEES`, `PROVIDER_CASH` | `PROVIDER_CASH`, `PROVIDER_FEES` | 08-09 |
| `OWNER_WITHDRAWAL` (the owner's entry) | `OWNER_WITHDRAWN`, `PROVIDER_CASH` | `PROVIDER_CASH`, `OWNER_WITHDRAWN` | 08-09 |

- The last two go both ways: the owner types them, no line is ever changed, so a mistake is answered by the reverse entry, under a new origin id.
- A story that adds a kind or an account does all of this. Without its line in the function, every entry using the value is refused.
  1. Its line in the table above (an account: in « Accounts » too).
  2. The value in `schema.prisma`, and a migration of its own: `ALTER TYPE "LedgerOriginKind" ADD VALUE '…';` (`"LedgerAccount"` for an account), then the whole `binah_ledger_check_transaction` statement copied from the last migration that wrote it, `CREATE FUNCTION` made `CREATE OR REPLACE FUNCTION`, its `SET search_path` kept, its line added to `CASE kind` (or the account added to a kind's line), no other rule removed.
  3. In `test/migrations/ledger.e2e-spec.ts`: the same line in `PLANNED`, and the two counts under the walk (cases tried, cases accepted).
  4. In `src/ledger/ledger-writes.spec.ts`: its migration in the list that `matching(GUARDS_OFF, migrations)` must answer (`['prisma/migrations/<name>/migration.sql']` in place of `[]`, sorted once there are several).
- An account also needs: the number of accounts in AC 9 of `test/ledger.e2e-spec.ts`; if it grows by a debit, `DEBIT_ACCOUNTS` in `ledger-lines.ts` and `debitSide` in `ledger-lines.spec.ts`; if its lines must name an order or a shop, its entry in `owner` in the walk, and a CHECK of its own in a later migration (`LedgerEntry_account_needs` may not be dropped, and a value cannot be used in the migration that adds it).
- The migration test runs the walk and the guard tests after every migration: a new function that loses another rule turns them red.

### What the database does not check

A balanced entry inside the list can still be wrong. Each case is held by the code of the story that writes it, and that story proves it:

| Wrong entry still accepted | Held by |
|---|---|
| A `COLLECTION` whose operation does not exist, did not succeed, is of another order or amount, or that is held instead of set aside | 08-04: one writer, `bookCollection`, in the settlement's transaction; `expectLedger`. 08-09's nightly run lists such entries |
| A release of less than what is held, split otherwise than the order's fees say, or while a dispute is open | 08-13: `escrowParts`, compared with the amount held |
| A refund taken from the wrong account, or shared wrongly between the shop and our revenue; a refund id that does not exist | 08-07: `refundedFees`, one refund per cause, `expectLedger`'s refund term |
| A `REFUND_SETTLED` under an id that is no disbursement, or « sent » while the provider said it failed: the database bounds it only by what is owed for that order | 08-07: written only in 08-14's hook, `expectLedger`'s refund term |
| A payout under an id that is no disbursement, or « settled » while the provider said it failed | 08-06: written only in 08-14's hook, `expectLedger`'s payout term. No table of disbursements exists here yet |
| A fee or a withdrawal reversed twice, or above our revenue or the cash; `PROVIDER_CASH` below 0 | 08-09: the owner's route refuses it, under a lock of its own |

## Numbers

Whole francs, debit +, credit −. Every row sums to 0. N1 and N2 are 08-03's orders: 13 000 F of books, 1 000 F of delivery, 10 % + 3 %.

| # | Event | Cash | Held | Suspense | Shop | Revenue | Other | Story |
|---|---|---|---|---|---|---|---|---|
| L1 | N1 paid, the reader pays the whole fee | +15 690 | −15 690 | | | | | 08-04 |
| L2 | N2 paid, fee shared (845 + 845) | +14 845 | −14 845 | | | | | 08-04 |
| L3 | N1 paid after its 15 minutes | +15 690 | | −15 690 | | | | 08-04 |
| L4 | N1 paid twice: L1, then the second success | +15 690 | | −15 690 | | | | 08-04 |
| L5 | L1 released | | +15 690 | | −14 000 | −1 690 | | 08-13 |
| L6 | L2 released, the shop pays its part | | +14 845 | | −13 155 | −1 690 | | 08-13 |
| L7 | An order of before 08-03 (14 000 F, 10 % on the shop) released | | +14 000 | | −12 700 | −1 300 | | 08-13 |
| L8 | An order at 0 % released (14 000 F): no revenue line | | +14 000 | | −14 000 | | | 08-13 |
| L9 | L1, dispute: 1 book of 4 000 F refunded before release | | +4 520 | | | | refunds −4 520 | 08-07 |
| L10 | L9 sent to the reader | −4 520 | | | | | refunds +4 520 | 08-07 |
| L11 | What remains of L9 released | | +11 170 | | −10 000 | −1 170 | | 08-13 |
| L12 | L2, same dispute: 4 000 + 260 F | | +4 260 | | | | refunds −4 260 | 08-07 |
| L13 | What remains of L12 released | | +10 585 | | −9 415 | −1 170 | | 08-13 |
| L14 | L5 leaves at 10:00, then is confirmed | −14 000 | | | +14 000 | | in flight −14 000, then +14 000 | 08-06 |
| L15 | MMGate's fees on L1 and L14, **supposed** 2 % and 1 % (314 + 140) | −454 | | | | | provider fees +454 | 08-09 |

- After L1 then L4: cash 31 380, held 15 690, suspense 15 690.
- In L5 and L6 our revenue is 1 690 F: 1 300 F of commission and 390 F meant for MMGate. The two are one line. MMGate's real fees are a cost, booked when they are known (L15), never guessed.
- After L1, L5, L14 and L15: cash 1 236 F = revenue 1 690 − fees 454. Our count must equal MMGate's `SOLDE`.
- Two orders of the same amount paid one after the other (08-11) are two ordinary L1, not a duplicate.

## Acceptance Criteria

- [x] 1. Given N1 awaiting payment, When the job reads « réussie », Then one transaction holds L1, its origin is the operation, `balanceOf` the order's escrow is 15 690, one `OrderEscrow` row exists, and the order is `PAID`; the same with N2 and L2.
- [x] 2. Given a payment confirmed for an order expired, cancelled, whose holds were released, or whose shop was suspended, When it is settled, Then L3 is booked, no `OrderEscrow` row exists, and the order does not move.
- [x] 3. Given an order something else had already paid (`ALREADY_PAID`), When a success arrives, Then L4 is booked and the money already held does not move.
- [x] 4. Given the same answer read twice, two instances settling the same operation, or an answer lost after the commit, When both end, Then one transaction exists.
- [x] 5. Given a booking that fails (a refused line), When the job settles, Then nothing is kept: the operation is still followed, the order is not paid, no copy is sold, no email leaves; the next read books it all.
- [x] 6. Given an UPDATE, a DELETE or a TRUNCATE (also `TRUNCATE "Order" CASCADE`) in plain SQL as the API's own role, Then the database refuses each, on both tables.
- [x] 7. Given rows written in plain SQL, without `post`: two lines that do not sum to 0, one line alone, a transaction with no line, a line added to an old transaction, a pair added to an old transaction, an escrow taken below 0, a held line without its order, an amount of 0, a line or an escrow naming another shop than its order's, two shops in one transaction, a payout returned after being confirmed, Then the commit (or the statement) fails and nothing is kept. The same for two orders in one transaction, money set aside or refunded moved to another shop, a payout queued above what the shop has, any line that is not in the closed list (every kind, account and side is tried), a second release of an order, refunds above what was received for the order, and a write outside READ COMMITTED.
- [x] 8. Given `post` called again with the same origin, Then the same lines answer `already` and write nothing, one after the other and at the same time; other lines throw.
- [x] 9. Given a line of 3 000 000 000 F and its opposite, Then they are written and read back exactly.
- [x] 10. Given a cancellation, an expiry, a suspension of the shop, a new « Payer » or the deletion of the reader's account at the same time as the settlement, When both end, Then there is no deadlock, and the ledger matches the order's final state (held if paid, suspense if not).
- [x] 11. Given an order paid before this story, or by the dev script `order:mark-paid`, Then it has no line and no `OrderEscrow` row, and nothing fails.
- [x] 12. Given each scenario above, When it ends, Then the balances recomputed from the orders and the payments alone equal the ledger's (`expectLedger`, plan.md).
- [x] 13. Given the rollback file run by a plain `psql -f`, Then it refuses and changes nothing once either table or `OrderEscrow` has a row; on empty tables it removes everything and the migration applies again.
- [x] 14. Given an order whose two fees are not its rates on its books (one franc off, or a rate changed alone), When it is written in plain SQL, Then it is refused; every order the migration of 08-03 filled, `providerFeeBps = 0` included, is accepted as it is.

## Edge Cases

- The amount held differs from the order's total: it is booked as received, never refused. 08-13 then does not release it and tells the owner.
- A fee or a share of 0 F has no line (L8). A transaction always has two lines or more.
- The reader's account is deleted: the lines stay. They hold no name and no number.
- An order cancelled after being paid does not exist yet: 08-07 brings it with its refund.

## UX

None. No route and no text change.

## Out of Scope

Release, freeze, 7-day alert, order pages (08-13); payouts (08-06); refunds (08-07); comparison with MMGate's balance, fees and withdrawals (08-09); statements (08-10).
