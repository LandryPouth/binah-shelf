# Plan — Story 08-04

## Implementation Context

Files:
- migration `<timestamp>_ledger` and `prisma/rollbacks/<same>.down.sql`; `schema.prisma` (three models, three enums, back-relations on `Order`, `Store`, `ProviderOperation`);
- new `apps/api/src/ledger/{ledger.module,ledger.service,ledger-lines}.ts`, `public/index.ts`, `ledger-lines.spec.ts`, `ledger-writes.spec.ts`;
- `apps/api/src/payments/`: new `collection-booking.ts`; `payment-settlement.service.ts` (one call), `payments.module.ts`, `payments-writes.spec.ts` (`OrderEscrow` too);
- `apps/api/src/orders/`: new `escrow-facts.ts` (`storeId` and `totalXaf` of an order by its id), one export in `public/index.ts`;
- `.dependency-cruiser.cjs`; `docs/legal/registre-des-traitements.md`; `docs/architecture.md`; `docs/deployment.md` (one line: the check before the migration);
- tests: `test/ledger.e2e-spec.ts`, `test/migrations/ledger.e2e-spec.ts`, new `test/fixtures/ledger-world.ts`; clean-up of `test/{payments,payments-orange,payments-duplicate,service-fees}.e2e-spec.ts`.

Search anchors: `PaymentSettlement.settle`, `markPaidIn`, `orderOutcome`, `OperationBook.lock`, `payments-boundaries`, `legal-register.spec.ts`, `binah_store_stock_changed` (the style of a database function).

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a stored balance; a sign written by a caller; an entry in a second transaction; touching `operation-book.ts`, `payment-poller.service.ts` or `provider/` (08-05 and 08-14 change them); any screen.

## What was wrong in the spec of 14/12

| Sentence | Why it is wrong | Now |
|---|---|---|
| « `disputes/public.openOn(orderId)` » | It does not exist. `disputes/public` gives only `outcomeOf` | 08-13 adds it |
| « no open dispute → released » | **A refund agreed by the shop or decided by the owner closes the dispute.** The job would have paid the shop the refunded books before 08-07 exists | 08-13: held too while a refund is owed and not booked |
| « `GET /v1/orders/{ref}` gains a money line from `orderMoney` » | `orders` may use neither `ledger` nor `payments` | 08-13: two routes in `payments` |
| `PROVIDER_CASH +total`, `ESCROW_HELD −…`, « balance reads 15 690 »; the index: both `+total` | Two conventions at once; the index's entries do not sum to 0 | One sign, `balanceOf` on the natural side |
| « No UPDATE or DELETE grant path » | The API connects as the owner of the tables: a revoked grant stops nothing | Triggers |
| « else it throws » | Only the code checked the balance | Deferred constraint triggers |
| No uniqueness said | A replay could book twice | Unique origin |
| `SHOP_PAID_OUT` (and the index's step 5) | The cash account never went down: it could not equal `SOLDE` | A payout ends in `PROVIDER_CASH`; what a shop was paid is the sum of its `PAYOUT_SETTLED` lines |
| « A late or unmatched success » | Forgets `ALREADY_PAID`, added by 08-01 | Every outcome but `PAID` |
| « confirmed by 09-03 » as another case | It is the same status, `HANDED_OVER`, with the same `handedOverAt` | One case |
| « guichet “À traiter” + email » | No address of the owner exists in the code; « À traiter » is a set of separate lists | 08-13 settles both |
| Exactly 24 h for both | A dispute may still be opened at 24 h 00 (09-04 includes it) | 08-13: a margin |
| 24 h « UTC », no clock said | `handedOverAt` comes from the API's clock; a second instance may differ | 08-13: the database's clock and the margin |
| « Revert; new tables only » | A rollback after a payment would lose the money's record | It refuses |
| Nothing on orders already paid, on test clean-up, on the legal register | The demo's orders and `order:mark-paid` have no operation; four e2e files delete orders | Here |
| « 09-04 before this story runs » | Landed, with 09-05 | Removed |

## Design

### Database

- `amountXaf` is `BIGINT`, though an order's amounts are 32-bit integers. A shop's or our own running amount can be larger, and widening a column of a table nobody may rewrite is costly. Prisma's `bigint` never leaves `ledger`: it answers a `number` and throws above 2^53 − 1. The CHECK has the same bound. Sums are done by Postgres, which widens them to `numeric`.
- Triggers, with functions written as the stock summary's (`SET search_path`, here ending with `pg_temp`):
  - `BEFORE UPDATE OR DELETE`, per row, and `BEFORE TRUNCATE`, per statement, on both tables: raise;
  - `AFTER INSERT`, `DEFERRABLE INITIALLY DEFERRED`, on `LedgerTransaction` and on `LedgerEntry`: the transaction's lines are counted and summed; for `ESCROW_HELD`, `SUSPENSE` and `REFUNDS_PENDING`, the order's sum on that account must not be above 0 (credit side).
- `lineCount` closes the hole a sum leaves: a balanced pair added later to an old transaction.
- A debit on one of the three accounts locks the order's row (`FOR NO KEY UPDATE`) before it sums: two transactions taking the same money queue, and the second reads what the first committed (READ COMMITTED, the API's isolation everywhere). Without the lock both would pass. A credit cannot take an account below 0 and locks nothing.
- `Order_fees_match_rates` (money review of 08-03) and the unique index `Order(id, storeId)`: what this migration puts on an existing table.
- Composite foreign keys `(orderId, storeId)` → `Order(id, storeId)` on `LedgerEntry` and `OrderEscrow`, beside the simple ones. MATCH SIMPLE skips a line with a null column: the accounts' CHECK already requires the shop on every shop's account, and the order on the accounts about one.
- The transaction check also refuses lines naming two shops: a release's `SHOP_AVAILABLE` line need not name the order, so the key alone would let it credit another shop. A line naming an order and no shop (`SUSPENSE`, `REFUNDS_PENDING`) counts as that order's shop.
- It refuses lines naming two orders: no planned entry needs two, and order 1's money could become order 2's refund.
- A debit of `SHOP_AVAILABLE` in a `PAYOUT_QUEUED` locks the shop's row (`Store`, `FOR NO KEY UPDATE`), then sums: the shop never goes below 0 by a payout, two at once included. No other entry is held to it: a refund leaves a debt.
- `PAYOUT_IN_FLIGHT` is checked like the order's accounts, keyed by the origin (the disbursement) and the shop, over the three payout origin kinds, so that the unique index of origins serves. Its debit locks the `PAYOUT_QUEUED` row, so a « settled » and a « returned » committing together queue.
- These sums are right in READ COMMITTED (each reads what the writer it queued behind committed), the only level the trigger accepts. A REPEATABLE READ or SERIALIZABLE writer keeps its old snapshot, and Postgres refuses the second writer only when both are SERIALIZABLE: beside a READ COMMITTED one it would take the same money again (review round 3).
- Each line is checked against one closed list, kind × account × side (spec.md, « What each entry may write »); anything else is refused, a new enum value included. It reads the line and its transaction's kind, already loaded: no query.
- The origin of an `ESCROW_RELEASE` is the order its `ESCROW_HELD` line names. That line is always there (the only debit the list gives a release), and origins are unique: one release per order.
- A credit of `REFUNDS_PENDING` locks the order's row, then compares the order's refunds owed with what was received for it: the credits of `ESCROW_HELD` and `SUSPENSE`, which only a `COLLECTION` writes. It bounds a refund after the release, which takes from accounts allowed below 0.
- The functions' `search_path` ends with `pg_temp`: otherwise a temporary table named as a ledger's table is read instead of it.
- Honest limit: the owner of a table can disable its triggers. They stop code, a script and a hand in `psql`, not someone who means it. A test refuses `DISABLE TRIGGER` and `session_replication_role` in `apps/api/src`.
- Indexes: `LedgerEntry(transactionId)`, `(account, orderId)`, `(account, storeId)`; `OrderEscrow(orderId)` where `closedAt IS NULL` (the work list).
- Foreign keys to `Order`, `Store` and `ProviderOperation` are `RESTRICT`, on delete and update. `originId` has none (it names several tables): `expectLedger` checks it.
- `createdAt` is the database's clock, in UTC, written by `post` in SQL.
- CHECK on `OrderEscrow`: `closedAt` and `closedAs` both or none; `refundedBooksXaf ≥ 0`, and 0 while `refundBookedAt` is null.

### The settlement's transaction

One unit of work, in this order: operation `SUCCEEDED` → intent → order, holds and stock (`markPaidIn`) → journal → **`OrderEscrow`, then `post`** → commit, where the database checks the balance → the shop's email.

Lock order, unchanged by this story, new locks last:

`PaymentIntent` → `ProviderOperation` → `Order` → `Store` (shared) → copies → stock summary → `OrderEscrow` → ledger.

The money going out (08-06, 08-07, through 08-14's doors `queue`, `resume`, `cancel`; its job goes disbursement → the hook's rows → ledger):

- a payout, retry included: `Store` (`FOR NO KEY UPDATE`) → `queue()` → the payout row → ledger. No order, no copy;
- a first refund: `Order` → `Store` (**`FOR SHARE` only**: « Accepter » holds the shop shared and waits for the order, a stronger lock would deadlock; corrected on 01/01/2027, see ../second-wave.md) → the refund row → `queue()` → ledger;
- a refund retry, `resume`, `cancel`: the disbursement door first, then `Order`.

| Meets | What it locks | Result |
|---|---|---|
| Checkout (`POST /orders`) | cart, copies, its own new order | No common order; copies in id order, as today |
| « Payer » | account, its payments, then intent, order, shop | Same order as the settlement: they queue |
| Cancel, expiry | order | First wins. Cancel or expiry first: the money goes to `SUSPENSE` |
| Suspension | shop | It waits, or `markPaidIn` reads `SUSPENDED` → `SUSPENSE` |
| Handover, dispute | order | The order is not paid yet: refused, or they wait and read `PAID` |
| Release (08-13) | order, then `OrderEscrow`, then ledger | Same order |
| Account deletion | account, then the payment's number | No ledger lock |
| Payout queued (08-06) | shop, then disbursement, then payout row | The settlement, the sweep and a checkout share the shop's row: the queue waits for them, or they for its commit. It waits for nothing else they hold, so no cycle |
| Two payouts of one shop | shop | They queue: the second reads the first's |
| Payout settled or returned | disbursement, then its `PAYOUT_QUEUED` line, and a key share on the shop (foreign key) | A queue does not block it. A suspension (`FOR UPDATE`) makes it wait, or waits for it: no cycle while a suspension locks no payout or disbursement row |
| Suspension | shop (`FOR UPDATE`) | It waits for a queue, a settled or a returned, or they for it; a queue takes the shop first, and 08-06 stops a suspended shop's payout through `maySend`, not by locking its rows |

The foreign keys take a key-share lock on `Order` (already held) and, for a held line, on `Store` (already shared by `markPaidIn`). A `SUSPENSE` line names no shop, so it adds no shop lock.

| Crash | What is left |
|---|---|
| Before the commit | Nothing. The operation is due again when its lease ends |
| After the commit, before the answer | All of it. The next try finds a final operation and stops; the unique origin is the second guard |
| After the commit, before the email | The money is right; the email is lost, as since 08-01 |

If booking fails for good (our bug), the payment stays unconfirmed and `PAYMENT_POLL_FAILED` reaches the owner at each read. This is chosen: a paid order without its entry would break rule A5 silently.

### Boundaries

- `ledger-boundaries`: `ledger` → `prisma`, `generated/prisma/(client|enums)`. Not `audit`: the caller writes the journal.
- `ledger-only-from-payments`: only `payments` and `admin` import `ledger/public`; nobody imports its internals.
- `payments-boundaries` gains `ledger/public`, `disputes/public` and `pricing/public` at once (all three are in the epic's Boundaries), so that 08-13, 08-06, 08-07 and 08-09 do not each edit the line. 08-05 edits the same line: keep both lists.
- `orders`, `disputes` → `ledger`: forbidden by the second rule; `orders-no-payments` stays.
- `ledger-writes.spec.ts`: only `ledger` writes the two tables, through the client or in SQL, and it holds no UPDATE, DELETE or TRUNCATE of them.

### Orders already paid

No backfill. In production payment has never been open: nothing to book. In development it would write the entries' rule a second time, in SQL, and make every developer's rollback refuse.
- A reader of the ledger gets « not followed » (no `OrderEscrow` row): 08-13 shows no line and never releases it; 08-10 does not list it.
- `order:mark-paid` books nothing: no money came. To follow an order in the browser, pay it with the simulated provider.
- Before the migration in production: payment closed, and no `COLLECT` operation `SUCCEEDED` (query in `docs/deployment.md`). 08-09's nightly run also lists successes without an entry.

### `expectLedger(prisma, orderIds)`

In `test/fixtures/ledger-world.ts`. It reads `Order`, `PaymentIntent`, `ProviderOperation`, `OrderEscrow`, and imports nothing from `ledger`, `payments` or `pricing`. For the orders given it recomputes and compares:
- cash = Σ of the amounts of `SUCCEEDED` collections;
- held, per order = its payment if `PAID` and not closed, else 0; suspense, per order = Σ of the other successes;
- available, per shop = Σ (books + delivery − shop's fee) of released orders; revenue = Σ of both fees of released orders;
- every transaction sums to 0, has `lineCount` lines, and its origin exists; every success has exactly one; `OrderEscrow` exists if and only if an outcome is `PAID`.

It runs after each scenario of `ledger.e2e-spec.ts`, and at the end of the four existing payment files. 08-13, 08-06 and 08-07 each add their term to it.

The clean-up of those files deletes orders: the same fixture gets `forgetLedger(prisma, orderIds)`, which disables the triggers, deletes and enables them again in one transaction. Each worker has its own database, so no other file sees it.

### Legal register and account deletion

- The three models are marked `/// @personal`: they name an order and a shop, so an income. The register's « Paiements » row gains the three tables, the purpose (« tenir le compte de l'argent reçu, retenu et versé ») and the duration (« écritures : jamais modifiées ni effacées, sans nom ni numéro ; durée non fixée »).
- No deletion hook: nothing of the person is in the rows, and the order they point to stays.
- The published privacy text: human to-do.

## Decisions

« Assumption (owner absent) » on 31/12/2026.

- **Split in two.** 08-04 writes the money that comes in, 08-13 moves it. The first touches payment confirmation, the database's guards and no screen; the second a job, disputes, an alert and two pages. Each is safe alone: without 08-13, money is recorded and stays held.
- **Debit +, credit −**, helpers instead of signs: the zero sum is then plain, and a wrong sign cannot be typed.
- **All accounts now, and the origins of the movements already described**, though seven stories use them: otherwise four stories running together would each change the same enums. Nothing writes the unused ones. The movements of undecided shape have no origin (spec.md, « Accounts »).
- **All `OrderEscrow` columns now**, for the same reason: 08-13 then has no migration, and 08-07 never edits the release (parallel.md).
- `OrderEscrow` replaces the index's `EscrowRelease`: the job, the alert and the pages need the orders *still held*; a table of releases does not give them without reading the whole ledger.
- A transaction row apart from its lines: the origin is unique once, not per line.
- Not in the journal: `PAYMENT_SUCCEEDED` and `PAYMENT_UNMATCHED` already say it.

While coding (31/12/2026):
- `Order_fees_match_rates` is added by this story's migration (asked by the money review of 08-03). The backfill of 08-03 satisfies it by construction: it wrote `shopFeeXaf` with the same rounding, `buyerFeeXaf = 0` and `providerFeeBps = 0`; the migration test replays it on old orders. Not `NOT VALID` then validated: the file is one transaction, the lock would be held as long.
- `REFUND_SETTLED` comes from the disbursement, not the refund (spec.md, index.md).
- `balanceOf` refuses an `orderId` or `storeId` key given without a value: ignored as a filter, it would answer every shop's money for one (08-06 would pay it out).
- `post` needs no runtime test of « am I in a transaction »: outside one, the header commits alone and the database refuses it.
- The triggers run at the API's isolation level, READ COMMITTED. Under any other the « below 0 » sum could read an old snapshot: the trigger refuses it (review rounds 2 and 3).

Review round 2 (31/12/2026), « Assumption (owner absent) »:
- One order per entry: checked against the specs of 08-06 (a payout names a shop and no order), 08-07 (a `Refund` has one order; a debt is netted by the balance, with no entry of its own), 08-09 (fees and withdrawals name none), 08-13 (one release per order) and 08-15 (no spec: its index line, the debt netted by the next payouts). A later story that needs two changes the trigger in its migration.
- The payout guard is the database's last word, not the rule: 08-06 locks the shop, reads the balance and queues no more than it.
- The isolation level is checked by the trigger rather than by a source test on `isolationLevel`: it holds whoever writes.

Review round 3 (31/12/2026), « Assumption (owner absent) »:
- A ledger write is accepted under READ COMMITTED only. The round 2 test raced two SERIALIZABLE sessions and expected one to pass: it now expects both refused, and adds a SERIALIZABLE writer beside a READ COMMITTED one. The changed expectation is a stricter rule, not a weakened test.
- The round 2 test « the money in flight for a payout is what its own payout entries put there » booked money in flight under `PROVIDER_FEE` and expected the confirmation refused: the booking itself is now refused. What it protected is kept with accepted shapes (money in flight under another disbursement, or less than asked under this one, confirms nothing). The payout kinds in the sum's filter are now only there for the index of origins.
- The migration is renamed `20261231230000_ledger` (it was dated 20:00 of 31/12): 08-12 merged `20261231210000_pricing_setting` and 08-14 takes `20261231220000`, and ours must sort after every merged one. A private database that applied the old name is recreated, not migrated.

The closed list (31/12/2026, after round 3), « Assumption (owner absent) »:
- Three reviews each found another wrong entry that balanced: the partial rules on payouts are replaced by one list, checked against every planned entry of 08-06, 08-07, 08-09 and 08-13 (and the index lines of 08-08 and 08-15). Every one fits; the list is the one proposed, unchanged.
- `SUSPENSE` → `ESCROW_HELD` is refused. A test of round 2 accepted it as « money set aside goes back to being held », but no spec plans it: money set aside is refunded (08-07), and an operation resolved by the owner is booked once, as held or set aside (08-09). The test now expects the refusal. A story that needs it adds its kind.
- Two rules beside the list, each a few lines and stated by a spec: one release per order (08-13, « the unique origin »), and no refund above what was paid (08-07). A refund closed without being paid (08-07 adds its kind) keeps counting as owed: if that story lets the order be refunded again, it changes this sum with the list.
- A `COLLECTION` is not compared with its operation in the database: it would tie the ledger's guard to `ProviderOperation` and `PaymentIntent`, which 08-14 and 08-09 change. The cases left to the code are in spec.md, « What the database does not check ».
- The « never below 0 » tests used shapes no story plans (held money sent straight to the cash, a release credited from the cash). They now use planned ones, with the same refusals expected.

Review round 1 (31/12/2026):
- Guards in the database rather than a note: the line's shop, one shop per entry, a payout never both confirmed and returned. 08-06 must give a payout's three entries its disbursement as origin (written in its spec).
- No origin added for a correction, a debt paid by the owner or a refund closed unpaid: none has a decided shape, and adding an enum value is one line.
- The migration is changed in place: it was applied to private test databases only.

Review round 4 (01/01/2027), « Assumption (owner absent) »:
- The migration test builds its database twice: at this story's version (old orders, rollback), then with every migration (the guards). A later migration that replaces the function is judged by the same tests; the price is that one which changes what these tests write (`Order`, `Store`, the payment's tables) has to keep them running.

## Lines to change in `index.md` (when this plan is accepted)

- Escrow (G4): the accounts and sign of this story; step 1 `PROVIDER_CASH` debit, `ESCROW_HELD` credit; step 5 `SHOP_AVAILABLE` → `PAYOUT_IN_FLIGHT` → `PROVIDER_CASH`; the invariant becomes « balance of `PROVIDER_CASH` = `SOLDE`, but for the operations in flight ».
- Boundaries: `ledger` → `prisma` only; `OrderEscrow` written by `payments`. Migrations: s4 (`LedgerTransaction`, `LedgerEntry`, `OrderEscrow`).
- Stories 13, 14, 15, the backbone and the appetite: `parallel.md`.

## Security Questions (for the STRICT review)

- Can any code path write a line without `post`, or change one?
- Can a payment be confirmed without its entry, or an entry exist without its payment?
- Can the same success be booked twice?
- Does a failure at commit reach the caller as an error (Prisma's interactive transaction), or is it lost?

## Test Plan

Unit: lines (sum, helpers, bounds), sources (who writes). e2e: 1 to 5 and 8 to 12, with transactions held open for the races of 10. Migration on a scratch database, in plain SQL: 6, 7, 9, 13 (`psql -f` without `ON_ERROR_STOP`). Break on purpose, one at a time, and see a test fail: the booking line removed; the origin's uniqueness; each trigger. No browser.

## Acceptance Traceability

1. `apps/api/test/ledger.e2e-spec.ts`::AC 1 (N1 and N2; the amount asked when the order's total moved since); `expectLedger` after every test.
2. `apps/api/test/ledger.e2e-spec.ts`::AC 2 (expired hold, released hold, swept order, cancelled, shop suspended).
3. `apps/api/test/ledger.e2e-spec.ts`::AC 3 (a success for an order already paid; paid by something else first).
4. `apps/api/test/ledger.e2e-spec.ts`::AC 4 (two instances at once; answer lost after the commit; operation followed again).
5. `apps/api/test/ledger.e2e-spec.ts`::AC 5.
6. `apps/api/test/migrations/ledger.e2e-spec.ts`::AC 6; `apps/api/src/ledger/ledger-writes.spec.ts`::never updates, deletes nor truncates them; nothing switches a trigger off, nothing drops or alters a guard.
7. `apps/api/test/migrations/ledger.e2e-spec.ts`::AC 7 (eight tests: balance and line count, lines added later, never below 0, two sessions at once, missing order or shop or 0 F, another shop than the order's, a payout never both confirmed and returned, confirmed and returned at once; and, from review round 2: one shop through an order's, one order, a payout queued above what the shop has, two at once, an isolation level other than READ COMMITTED, a temporary table; and, from review round 3: a SERIALIZABLE writer beside a READ COMMITTED one, money in flight under another origin kind, a payout queued or returned on another account, a payout confirmed straight from the shop's money; and, with the closed list: every kind, account and side (162 cases), a payout's entry written backwards, a refund sent, a fee or a withdrawal taking a shop's money, one release per order, refunds above what was received, a kind or an account added later). The accepted shapes: six tests there (partial refund in two disbursements, whole refund with a debt, money set aside, payout partly confirmed and returned, queued again, a fee or a withdrawal reversed).
8. `apps/api/test/ledger.e2e-spec.ts`::AC 8 (same origin in turn and at once); `apps/api/test/migrations/ledger.e2e-spec.ts`::AC 8 (the unique origin).
9. `apps/api/test/ledger.e2e-spec.ts`::AC 9; `apps/api/test/migrations/ledger.e2e-spec.ts`::AC 9.
10. `apps/api/test/ledger.e2e-spec.ts`::AC 10 (nine tests: expiry, sweep, the settlement first for the sweep and for a suspension, cancellation, cancel asked, suspension, new « Payer », account deleted).
11. `apps/api/test/ledger.e2e-spec.ts`::AC 11; `apps/api/test/migrations/ledger.e2e-spec.ts`::applies over the orders 08-03 filled, and books nothing.
12. `apps/api/test/fixtures/ledger-world.ts`::expectLedger, run after every test of `apps/api/test/ledger.e2e-spec.ts` and at the end of `payments`, `payments-orange`, `payments-duplicate`, `service-fees`; `apps/api/test/ledger.e2e-spec.ts`::AC 12 sees a payment with no entry.
13. `apps/api/test/migrations/ledger.e2e-spec.ts`::AC 13 (empty tables; escrow row; entries).
14. `apps/api/test/migrations/ledger.e2e-spec.ts`::an order's two fees are its rates on its books; applies over the orders 08-03 filled.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

- **Migration's lock:** new tables, and one CHECK and one unique index on `Order` that read its rows (none is rewritten) and stop writes of `Order` (reads too for the CHECK) meanwhile: a small table while payment has never been open. The foreign keys take a short lock that stops writes on `Order`, `Store` and `ProviderOperation`. The file sets `lock_timeout` to 5 s first and resets it last: behind a long transaction it fails and leaves nothing, rather than queue every order. Then `docs/deployment.md`, « Si une migration échoue ».
- **Code only:** close payment first, then revert. The tables stay readable. The old code books nothing: never leave payment open on it.
- **Tables:** API stopped, then the rollback file. One `DO` block: it locks the three tables, refuses if one has a row, else drops tables, functions, types, `Order_fees_match_rates` and `Order_id_storeId_key` and removes its `_prisma_migrations` row. One block, so a refusal changes nothing under a plain `psql -f`. After the first payment there is no way back: correct forward.

## Review findings

### Round 1 — PASS (Opus, full diff: money, locks, database rules; HEAD 4e09963a)

- [x] P2-1 `migration.sql` `binah_ledger_check_transaction` — held money of shop A's order can be released to shop B: nothing ties a line's or an escrow's `storeId` to the order's shop — fix: composite foreign key `(orderId, storeId)` to `Order(id, storeId)` on `LedgerEntry` and `OrderEscrow`, with an SQL test
  - done: composite keys on `LedgerEntry` and `OrderEscrow`; one shop per transaction (a release's shop line need not name the order); SQL test on every account
- [x] P2-2 `tasks.md`, launch checklist — the two deploy gates are missing, and the to-do names only one of the two queries — fix: name both, run `node scripts/launch-checklist.mjs`
  - done: tasks.md names both deploy queries and the one after the deploy; launch checklist regenerated
- [x] P3-1 "the amount booked is the one we asked for" has no test — fix: move delivery and total by 500 F between "Payer" and the success
  - done: test moves the delivery and the total by 500 F before the success: 15 690 F booked
- [x] P3-2 origins are not complete as the spec says: correcting a wrong entry, the owner paying a shop's debt, closing a refund without paying it — fix: add them, or correct the sentence
  - done: sentence corrected, with what 08-07, 08-09 and 08-15 add; no origin added (no decided shape)
- [x] P3-3 `PAYOUT_IN_FLIGHT` may go below 0: settled and returned both pass for one payout — fix: guard, or written for 08-06
  - done: database guard per disbursement and shop, two sessions queued; written in 08-06's spec
- [x] P3-4 `docs/deployment.md` — old code still serving confirms payments without an entry — fix: a query to run after the deploy, and what to do if a count is not 0
  - done: query after the deploy and what to do with each row, in docs/deployment.md
- [x] P3-5 the second pre-check query fails when 08-03 is not applied yet — fix: say when to run it
  - done: run only when 08-03 is already applied, with a query that says so
- [x] P3-6 a replayed paid operation never goes to review — fix: note for 08-09 (accepted here, only a hand edit causes it)
  - done: noted in 08-09's spec
- [x] P3-7 `ledger-writes.spec.ts` — case-sensitive patterns, no DROP TRIGGER / DROP FUNCTION / CREATE OR REPLACE, later migrations not read
  - done: SQL read in any case; DROP TRIGGER, DROP FUNCTION, CREATE OR REPLACE of the ledger's guards; every other migration read
- [x] P3-8 "settlement first, the other waits" has no forced-order test (expiry sweep, suspension)
  - done: two forced-order tests (sweep, suspension): the settlement stopped with its locks, the other seen waiting

### Round 2 — PASS (Opus, full diff at 9ef0586a, 31/12/2026)

- [x] P2-1 `migration.sql` `binah_ledger_check_transaction` — a line that names its order but not its shop (`SUSPENSE`, `REFUNDS_PENDING`) skips the one-shop rule: shop B can carry shop A's debt — fix: count the shops of the lines and of the orders they name; two SQL tests
  - done: the shop of a line's order counts (`COALESCE` with `Order.storeId`); SQL test with money set aside and a refund after release, each to shop B
- [x] P2-2 `story-08-06-daily-payouts/spec.md:40` — "a retry is a new disbursement, queued again" pays twice once the returned money left with the next batch — fix: the database refuses a `PAYOUT_QUEUED` that takes `SHOP_AVAILABLE` below 0, and the note says to lock the shop, read the balance and refuse above it, a retry included
  - done: a `PAYOUT_QUEUED` debit of `SHOP_AVAILABLE` locks the shop's row and refuses below 0, two sessions tested, a refund still may; 08-06's note: lock, read, refuse above the balance, a retry included
- [x] P3-1 the payout check scans the whole ledger — fix: filter on the three payout origin kinds, so the unique index serves
  - done: filtered on the three payout origin kinds; test: money put in flight under another kind is not counted (the plan of the query was not re-measured here)
- [x] P3-2 one entry can move order 1's held money into order 2's refund — fix: one transaction names at most one order, unless a planned entry needs two
  - done: one order per entry; no planned entry needs two (Decisions, review round 2); SQL test
- [x] P3-3 `search_path` lets a temporary table hide the ledger — fix: `pg_catalog, public, pg_temp`
  - done: `pg_catalog, public, pg_temp` on both functions; test with a temporary `LedgerEntry`
- [x] P3-4 the "never below 0" guard holds only in READ COMMITTED — fix: source test refusing `isolationLevel` in `payments` and `ledger`, or a check in the trigger
  - done: the trigger refuses REPEATABLE READ; SERIALIZABLE tested as holding
- [x] P3-5 `ledger-writes.spec.ts` `GUARDS_OFF` — dropping the constraints, the tables or altering the functions goes unseen
  - done: replica triggers, dropped constraints, columns, tables and unique indexes, altered functions; each pattern seen red without its line
- [x] P3-6 notes: 08-06 (`SHOP_PAID_OUT` does not exist, 500 000 F cap means several disbursements, partly paid failure books both parts), 08-07 (the shop on every line, origin of `REFUND_SETTLED`), lock order in plan.md
  - done: notes in 08-06 and 08-07's specs, lock order in plan.md; `SHOP_PAID_OUT` replaced in 08-06's requirement

### Round 3 — PASS (Opus, full diff at 5c1f8bdb, 31/12/2026)

- [x] P2-1 `migration.sql:178` (claim also at `:160` and `plan.md:56`) — SERIALIZABLE does not hold: beside a READ COMMITTED writer it keeps its old snapshot and takes the same money again — fix: accept a ledger write under READ COMMITTED only; correct the message, the comment, plan.md and the test; add the mixed case
  - done: the trigger accepts READ COMMITTED only; test/migrations « the ledger is written under READ COMMITTED only… » and « a SERIALIZABLE writer never takes again what a READ COMMITTED one took since it began », both red on the old text and with the check removed
- [x] P2-2 `migration.sql:215-236` — the payout guards are bypassed by another origin kind debiting `PAYOUT_IN_FLIGHT`, by a `PAYOUT_QUEUED` funded from another account, by a `PAYOUT_SETTLED` straight from `SHOP_AVAILABLE` — fix: in the `LedgerEntry` branch, money in flight is for the three payout kinds only, `PAYOUT_QUEUED` and `PAYOUT_RETURNED` use `SHOP_AVAILABLE` and `PAYOUT_IN_FLIGHT` only, `PAYOUT_SETTLED` uses `PROVIDER_CASH` and `PAYOUT_IN_FLIGHT` only; one test per bypass
  - done: the rule added; test/migrations « money in flight is moved by a payout’s own entries only… », « a payout is queued from, and returned to, the shop’s money only », « a payout is confirmed from what is in flight to the cash… », each red with its clause removed; « the money in flight for a payout is what its own payout entries put there » rewritten, red without the origin in the sum. The side of a line was left unchecked (reported, not in the finding): closed since by the closed list (Decisions)
- [x] P2-3 `story-08-09-reconciliation-and-money-view/spec.md:13` and `:21` — « `PLATFORM_REVENUE → OWNER_WITHDRAWN` » would write a withdrawal that never lowers the cash — fix: debit `OWNER_WITHDRAWN`, credit `PROVIDER_CASH`; a fee is debit `PROVIDER_FEES`, credit `PROVIDER_CASH`; withdrawable = revenue − fees − withdrawn
  - done: 08-09 reworded; signs read in `ledger-lines.ts` (`OWNER_WITHDRAWN`, `PROVIDER_FEES` and `PROVIDER_CASH` grow by a debit). A note, no test
- [x] P3-1 `story-08-06-daily-payouts/spec.md:42`, `story-08-07-refunds-whole-or-partial/spec.md:49` — the lock notes contradict 08-14 (its doors are called before the caller's own rows) — fix: write the order for a payout, a first refund, and a retry, resume or cancel
  - done: the three orders written in plan.md and in 08-06 and 08-07, read against 08-14’s `disbursements.service.ts` and plan. A note, no test
- [x] P3-2 `story-08-06-daily-payouts/spec.md:44` — « a larger balance takes several » disbursements: 08-14 allows one per `(kind, originId)` beside retries, and a retry asks exactly the unpaid part — fix: correct the note
  - done: 08-06’s note corrected. A note, no test
- [x] P3-3 `plan.md:85` — « Payout settled or returned: No shop lock » is wrong: the foreign key shares the shop's row — fix: correct the row; 08-06 blocks a suspended shop through `maySend`, not by locking
  - done: row corrected in plan.md, `maySend` in 08-06. A note, no test
- [x] P3-4 `story-08-07-refunds-whole-or-partial/spec.md` notes — a payout and a debt-making refund in one database transaction are refused (the payout check sums at commit) — fix: one line in 08-07's notes
  - done: line in 08-07’s notes. A note, no test
- [x] P3-5 `apps/api/test/ledger.e2e-spec.ts:573` — AC 9 asserts a whole-database total of money in flight — fix: compare with `before`
  - done: compared with `before`; « AC 9: 3 000 000 000 F is read back exactly… », with 100 F left in flight: red with the old assertion, green with this one

### Round 4 — PASS (Opus, full diff at 56b58cea, 01/01/2027)

- [x] P2-1 `spec.md` « What each entry may write », `test/migrations/ledger.e2e-spec.ts` — the instruction to the next stories cannot be followed, and nothing tests a later version of the guard function — fix: run the walk and the guard tests after every migration, compare the enum with `PLANNED` by equality, correct the instruction
  - done: the walk and the guard tests run in « the guards, as they are after every migration »; « every kind, account and side… » compares kinds and accounts by equality; instruction rewritten. Tried with a temporary later migration, then reverted: a new kind and a new account as instructed, 40 of 40 and 19 of 19; a replacement that loses the refund bound and the payout guard, 4 red (« what is in flight for a payout never goes below 0… », « a payout confirmed and returned at the same time… », « the money in flight for a payout is what its own payout entries put there », « an order is never refunded more than was received… »)
- [x] P3-1 `spec.md` « Accounts », `story-08-09` notes, `schema.prisma` — three movements of 08-09 have no possible entry and are not named — fix: name them, correct the schema comment
  - done: named in spec.md and in 08-09's notes; schema comment corrected, no migration diff. A note, no test
- [x] P3-2 `spec.md` « What the database does not check » — the refund's side is missing — fix: one row for 08-07
  - done: row added. A note, no test
