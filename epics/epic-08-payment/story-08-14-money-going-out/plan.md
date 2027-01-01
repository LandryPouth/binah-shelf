# Plan — Story 08-14

## Implementation Context

All paths under `apps/api/` unless said.

| File | Change |
|---|---|
| `prisma/migrations/<timestamp>_disbursements/migration.sql`, `prisma/rollbacks/<same>.down.sql`, `prisma/schema.prisma` | new tables, `ProviderOperation` (below) |
| `src/payments/disbursements/disbursement-rule.ts` + spec | new, pure: answers, pieces, next status, constants |
| `src/payments/disbursements/disbursement-hooks.ts` | new: the registry and its types |
| `src/payments/disbursements/disbursements.service.ts` | new: `queue`, `resume`, `cancel`, `restart`, `gate` |
| `src/payments/disbursements/disbursement-book.ts` | new: every write of the job (T1 to T3 below), stops, alerts |
| `src/payments/disbursements/disbursement-job.service.ts` | new: the cron, the calls |
| `src/payments/disbursements/money-out.config.ts` + spec | new: `MONEY_OUT`, `MONEY_OUT_DAILY_MAX_XAF` |
| `src/payments/{payment-poller.service,operation-book,operation-step,payments.service}.ts` | « Collections » below, nothing more |
| `src/payments/provider/{normalise,simulated.provider}.ts` + specs | below. `mmgate.provider.ts` and `payment-provider.ts`: no change |
| `src/payments/payments.module.ts`, `src/payments/public/index.ts` | providers added; the public index exports `Disbursements`, `DisbursementHooks`, `DisbursementJob` for the e2e |
| `src/payments/payments-writes.spec.ts` | who writes the new tables; `.disburse(` called by the job's file only |
| `src/common/cron-lock.ts` | `DISBURSEMENTS: 18` |
| `src/common/config/env.ts`, `.env.example`, `vitest.config.e2e.ts` (both variables `''`), `docs/deployment.md` | two variables; `REQUIRED_WHEN`: `SENTRY_DSN` when `MONEY_OUT` is `on` |
| `src/legal-register.spec.ts` | `MoneyOutGate` in `NO_PERSONAL_DATA` |
| `src/admin/{journal-kinds,journal.presenter}.ts`, `packages/shared/src/audit.ts`, `apps/web/messages/{fr,en}.json` | two journal codes; subject `MoneyOutGate` reads as a setting |
| `docs/legal/registre-des-traitements.md`, `docs/ops/{runbook,alerts}.md` | rows |
| `test/disbursements.e2e-spec.ts`, `test/disbursements-crash.e2e-spec.ts`, `test/disbursements-collections.e2e-spec.ts`, `test/migrations/disbursements.e2e-spec.ts` | new |

Search anchors: `PaymentPoller.claim`, `giveUpStaleSending`, `OperationBook.lock`, `writeCollected`, `storedAnswer`, `stepAfterStatus`, `databaseNow`, `withCronLock`, `REQUIRED_WHEN`, `TranslationSwitch` (a single-row table and its journal line).

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a second open operation; a call inside a transaction; a hook called outside one; a stored paid amount; `X-MMGate-Confirm-Duplicate` on a payout; a shared helper between `OperationBook` and the new book (two cases only); `payment-settlement.service.ts` (08-04 alone changes it).

## Model

```prisma
enum DisbursementKind { SHOP REFUND }
enum DisbursementStatus { QUEUED IN_PROGRESS UNKNOWN HELD SUCCEEDED FAILED }

/// @personal
model Disbursement {
  id          String             @id @default(uuid()) @db.Uuid
  kind        DisbursementKind
  originId    String             @db.Uuid   // 08-06's payout, 08-07's refund: no foreign key, it names two tables
  retryOfId   String?            @unique @db.Uuid   // the FAILED one this pays the rest of; relation to itself, Restrict
  operator    PaymentOperator
  msisdn      String             // 9 digits; masked 30 days after the end
  amountXaf   Int
  status      DisbursementStatus @default(QUEUED)
  reason      String?            // code, when HELD or FAILED
  pieceMaxXaf Int?               // the last usable capacity a 311 gave
  nextStepAt  DateTime           // QUEUED: not sent before. IN_PROGRESS: not ended again before (a hook that threw)
  triesFrom   DateTime           // refusals are counted from here: creation, then the last resume
  alertedAt   DateTime?          // when the owner was last told it waits; null again at each new status
  mismatch    String?            // amount | recipient | both, on every row of the origin; only the owner's answer clears it
  createdAt, updatedAt, settledAt?
  operations  ProviderOperation[]
  @@unique([kind, originId], map: "Disbursement_once_per_origin", where: raw("\"retryOfId\" IS NULL"))
  @@index([status, nextStepAt])
  @@index([settledAt])
}

/// One row: whether money may leave. No personal data.
model MoneyOutGate {
  id String @id @db.Uuid   // a fixed uuid, CHECK
  stoppedAt DateTime?   stopCode String?   stopId String?   stopDisbursementId String?   alertedAt DateTime?   updatedAt DateTime @updatedAt   // stopId: new at every cause; stopDisbursementId: the row of the cause shown
}
```

`ProviderOperation`: `intentId` nullable; new `disbursementId?` (relation, Restrict), `amountXaf?` (the piece; null for a collection, whose amount is its intent's); `@@unique([disbursementId], map: "ProviderOperation_one_open_payout", where: raw(… 'SENDING','ACCEPTED','PENDING','UNKNOWN','REQUIRES_REVIEW'))`; `@@index([disbursementId, createdAt])`.

The gate's row is inserted by the migration, open. **A missing row reads as stopped.** No column says who restarted it: the journal does.

### States

| From | To | When | Hook |
|---|---|---|---|
| — | `QUEUED` | `queue` | — |
| `QUEUED` | `IN_PROGRESS` | T1 wrote an operation | — |
| `QUEUED` | `HELD` | `maySend` answers no (`ORIGIN_REFUSED`); the next piece alone is above the day's limit (`ABOVE_DAILY_LIMIT`), the gate left open | `held` |
| `QUEUED`, `HELD` | `FAILED` | `cancel` (`CANCELLED`) | `failed` |
| `IN_PROGRESS` | `QUEUED` | a piece read as paid and some left; 311; known 600; 305, 307, token; a call that never left | — |
| `IN_PROGRESS` | `SUCCEEDED` | paid part = amount | `paid` |
| `IN_PROGRESS` | `FAILED` | 403 (`REFUSED`), 310 (`BAD_NUMBER`) | `failed` |
| `IN_PROGRESS` | `HELD` | `IDENTIFICATION`, `INVALID_REQUEST`, `TRIES_EXHAUSTED`; `NOT_SENT`: a paid piece no status read said, with money left | `held` |
| `IN_PROGRESS` | `UNKNOWN` | its operation is `UNKNOWN` or `REQUIRES_REVIEW` | `held` (`UNKNOWN`) |
| `IN_PROGRESS` | `UNKNOWN` | a late answer to an operation given up as unknown, before its end could say so | — |
| `UNKNOWN` | `IN_PROGRESS` | a late answer, or the owner (08-09), gave the IDOPER of an operation that would pay all that is left; of a smaller piece, it stays `UNKNOWN` until that piece ends | — |
| `UNKNOWN` | `SUCCEEDED` | the operation is now `SUCCEEDED` and all is paid | `paid` |
| `UNKNOWN` | `HELD` | the operation is now `CANCELLED` (MMGate's « 403 » ends it `FAILED` instead), or `SUCCEEDED` with money left (`NOT_SENT`): never sent again without a hand | `held` |
| `HELD` | `QUEUED` | `resume` | — |
| `QUEUED`, `HELD`, `IN_PROGRESS` | `UNKNOWN` | a mismatch, once no operation of it is followed (`QUEUED` and `HELD` pass through `IN_PROGRESS`) | `held` (`UNKNOWN`) |

`SUCCEEDED` and `FAILED` are final. `FAILED` may have a paid part: the hook always gets `paidXaf` and `unpaidXaf`.

### SQL the schema cannot say

First `SET lock_timeout = '5s';`, last `RESET lock_timeout;`.

```sql
ALTER TABLE "Disbursement"
  ADD CONSTRAINT "Disbursement_amount_range" CHECK ("amountXaf" BETWEEN 1 AND 500000),
  ADD CONSTRAINT "Disbursement_msisdn_shape" CHECK ("msisdn" ~ '^(6[0-9]{8}|[*]{7}[0-9]{2})$'),
  ADD CONSTRAINT "Disbursement_masked_when_settled" CHECK ("msisdn" !~ '^[*]' OR "settledAt" IS NOT NULL),
  ADD CONSTRAINT "Disbursement_settled_when_final" CHECK (("status" IN ('SUCCEEDED', 'FAILED')) = ("settledAt" IS NOT NULL)),
  ADD CONSTRAINT "Disbursement_reason" CHECK (("status" IN ('HELD', 'FAILED')) = ("reason" IS NOT NULL)),
  ADD CONSTRAINT "Disbursement_piece_max" CHECK ("pieceMaxXaf" >= 500);
ALTER TABLE "MoneyOutGate"
  ADD CONSTRAINT "MoneyOutGate_single" CHECK ("id" = '<the fixed uuid>'),
  ADD CONSTRAINT "MoneyOutGate_stop" CHECK (("stoppedAt" IS NULL) = ("stopCode" IS NULL));
ALTER TABLE "ProviderOperation"
  ADD CONSTRAINT "ProviderOperation_one_parent" CHECK (num_nonnulls("intentId", "disbursementId") = 1),
  ADD CONSTRAINT "ProviderOperation_parent_of_kind" CHECK (("kind" = 'COLLECT') = ("intentId" IS NOT NULL)),
  ADD CONSTRAINT "ProviderOperation_payout_amount" CHECK (("disbursementId" IS NULL) = ("amountXaf" IS NULL) AND "amountXaf" > 0);
```

(The last CHECK is null, so true, for a collection.) Two functions, `LANGUAGE plpgsql SET search_path = pg_catalog, public`, three triggers:

1. `ProviderOperation`, `AFTER INSERT`, per row, `WHEN (NEW."disbursementId" IS NOT NULL)`: lock the disbursement `FOR UPDATE`, sum its operations not `CANCELLED`, raise `ProviderOperation_payout_above_total` when the sum is above its amount.
2. `ProviderOperation`, `BEFORE UPDATE`, per row, `WHEN (OLD."disbursementId" IS NOT NULL AND (NEW."amountXaf" IS DISTINCT FROM OLD."amountXaf" OR NEW."disbursementId" IS DISTINCT FROM OLD."disbursementId" OR (OLD."state" IN ('SUCCEEDED', 'CANCELLED') AND NEW."state" <> OLD."state")))`: raise `ProviderOperation_payout_frozen`.
3. `Disbursement`, `BEFORE UPDATE`, per row: raise when `kind`, `originId`, `retryOfId`, `operator`, `amountXaf` or `createdAt` changes; when `msisdn` changes to anything but `'*******' || right(OLD."msisdn", 2)`; when a final row changes `status` or `reason`; when the status becomes `SUCCEEDED` and the sum of its `SUCCEEDED` operations is not its amount; when it becomes final while an operation is not final.

Triggers 1 and 2 have a `WHEN` on `disbursementId`: a collection never calls a function.

### Migration on existing rows

- Rows of before: `intentId` set, the two new columns null. They pass the three CHECKs. Nothing is rewritten.
- `ALTER TABLE "ProviderOperation"` takes an exclusive lock, and the CHECKs read the table once: a few milliseconds on a table that is empty in production (payment never opened). `NOT VALID` then `VALIDATE` would gain nothing: Prisma runs the file as one transaction, the lock is held to its end. Behind a long transaction the file fails after 5 s and leaves nothing.
- Old code on the new schema (during a deploy): it writes collections as before, and they pass. No `DISBURSE` row exists before 08-06.

## Sending, step by step

Every time compared or written is the database's (`databaseNow(tx)`). `tick(clock?)` lets a test add an offset to it.

One tick, in this order: (1) stale `SENDING` older than 2 min → `UNKNOWN`; (2) status reads due; (3) ends left undone; (4) sends, when the switch is on; (5) masking; (6) reminders. Reads start until 30 s, sends until 60 s; lock timeout 120 s, minimum hold 5 s.

| Step | One transaction | Locks, in order |
|---|---|---|
| **T0** | `queue`: `INSERT … ON CONFLICT DO NOTHING`, then read and compare. With `retryOf`: lock the failed row first | caller's own, then the row |
| Balance | none: `provider.balance()`. No answer, or one we cannot read: no send in this run. `auth`: stop `AUTH` | — |
| **T1** | Gate `FOR UPDATE`: stopped or missing → end. Oldest `QUEUED` row due, of a kind with a hook, `FOR UPDATE SKIP LOCKED`. Piece = `nextPiece`. Day's sum + piece above the limit → stop, end. `maySend(tx, d)`. Insert the operation `SENDING`; disbursement `IN_PROGRESS` | gate → disbursement → operation |
| Call | none: `disburse({ msisdn, amountXaf: piece, partnerRef: operation.id })`, once. If more than 10 s passed since T1's commit (a monotonic clock), it is not made: answer `not_called` | — |
| **T2** | The answer on the operation (from `SENDING` or `UNKNOWN` only; for a 600, the request it repeats is looked for here), and the gate's stop when the answer asks one. **No hook here** | gate → disbursement → operation |
| Read | none: `provider.status(idoper)`, after a claim `FOR UPDATE SKIP LOCKED` that moves `nextPollAt` past a lease, as the payment job | operation |
| **T2'** | The status on the operation (`stepAfterStatus`, `nextPollAt` with no hold) | disbursement → operation |
| **T3** | `end(id)`: reads all the operations, decides the next status (`nextStatus`, pure), writes it, calls `settled(tx, outcome)` when there is one | disbursement → operations → the hook's own rows |

- **Why T2 and T3 are apart:** a hook that throws must never cost us an IDOPER. T2 keeps what MMGate said; T3 draws the consequences, whole or not at all.
- T3 runs right after T2 or T2'. Step (3) of the tick runs it for what a crash left: `IN_PROGRESS` with no operation in `SENDING`, `ACCEPTED`, `PENDING`; `UNKNOWN` with none in `UNKNOWN`, `REQUIRES_REVIEW`; `nextStepAt` passed.
- T2 is retried on `WRITE_RETRY_MS`; past the last try, `PAYMENT_ANSWER_LOST` with the operation and its IDOPER (`IDOPER-…`), as 08-01. An IDOPER already taken (P2002): `UNKNOWN`, `PAYMENT_IDOPER_TAKEN`, stop. An answer for an operation already final: the same report, nothing written.
- `maySend` or `settled` that throws: its transaction is undone, `DISBURSEMENT_HOOK_FAILED` is reported, and a write of its own puts `nextStepAt` 5 min later, so the row does not hold up the others.
- The day's sum: operations `DISBURSE`, not `CANCELLED`, created in the last 24 h.
- Any operation that becomes `UNKNOWN`, a stale one included, stops the gate.
- Shutdown: `onModuleDestroy` takes no new send and waits for the running tick. If it is killed all the same, the table below applies.

### What a crash leaves

| Crash | Left in the database | Next run |
|---|---|---|
| Before T0's or T1's commit | nothing new | sent as if new |
| After T1, before the call | `SENDING`; nothing left, but we cannot know | after 2 min `UNKNOWN`, gate stopped, owner. Never sent again |
| During the call, or after MMGate took it | the same | the same |
| After the answer, before T2 | the same; MMGate may have paid | the same |
| After T2 (accepted) | `ACCEPTED` with its IDOPER | followed to its end |
| After T2 (refused, 311, 600) | operation `CANCELLED`, disbursement `IN_PROGRESS` | T3 |
| After T2 (305, 307, unknown) | the same or `UNKNOWN`, gate stopped in the same commit | T3; the report is sent by step (6) |
| During a status read | the lease | read again after it |
| After T2', before T3 | operation final, disbursement `IN_PROGRESS` | T3, the hook called once |
| During T3 (a hook that throws too) | nothing of T3 | T3 again; after a throw, 5 min later |
| After T3 | all of it | nothing: the row is final or `QUEUED` |

### Two instances and collections

- The cron lock keeps one job. If it fails (its 120 s passed), the gate's row lock puts the T1s one after the other, the status `IN_PROGRESS` and the unique index stop a second operation.
- Lock order: gate → disbursement → operation → the hook's rows (order, refund, `OrderEscrow`, ledger, as 08-04 orders them). Collections: intent → operation → order → … → ledger. The two never lock the same parent, and never an operation of the other kind. `queue`, `resume` and `cancel` never lock the gate; `restart` locks only it.
- A caller of `cancel` or `resume` calls it before it locks its own rows, or it could cross T3.
- Step (1) updates operations only: triggers 1 and 2 do not lock a disbursement on such an update.

## The rule, by hand

`nextPiece(unpaid, pieceMax, asked)`; `asked` = the amounts of all the operations of this disbursement.

- `pieceMax` null: `unpaid`, whole.
- else, from `min(unpaid, pieceMax)` down to 500, the first `p` not in `asked` with `unpaid − p` = 0 or ≥ 500; none → null (wait 30 min, `pieceMax` cleared).
- null too when `pieces paid + ceil(unpaid / pieceMax)` > 10.

| Total | Capacity | Pieces | Sum |
|---|---|---|---|
| 14 000 | none | 14 000 | 14 000 |
| 14 000 | 5 000 | 5 000, 4 999, 4 001 | 14 000 |
| 10 000 | 5 000 | 5 000, 4 500, 500 | 10 000 |
| 5 200 | 5 000 | 4 700, 500 | 5 200 |
| 1 000 | 500 | 500, then none: waits 30 min, then 500 whole | 1 000 |
| 900 | 600 | none: waits, then 900 whole | 900 |
| 300 | 200 | none: waits, then 300 whole | 300 |
| 14 000 | 5 000, then 3 000 | 5 000, (4 999 refused), 3 000, 2 999, 2 501, 500 | 14 000 |
| 500 000 | 5 000 | 100 foreseen: waits; `HELD` at the 6th refusal | — |

A capacity is usable when, rounded down, it is at least 500 and below the amount refused. The refusals counted: operations `CANCELLED` with `raw.kind` `modem_liquidity` or `duplicate`, created after the later of `triesFrom` and now − 24 h.

**The request a 600 repeats:** another operation, of either kind, with an IDOPER, same number, same amount, created less than 10 min before (MMGate's own window). Without one, something outside our records sent it (a proxy that repeats a POST, a payout from the dashboard): the money may already have left. So `UNKNOWN`, never sent again.

## `normalise('disburse')`

- `inserted` covers 300 and 301 on a payout, as 200 and 201 on a collection: a 300 beside `DOUBLON_OPERATION_PROBABLE` is followed when it has an IDOPER, else `unknown`.
- An IDOPER beside any code but 600 → `accepted`, with `unexpected` unless 300 or 301.
- 500 / 501 → `unknown`. `common` keeps `auth` for the balance route.
- 302, 303, 304, 306 → new kind `identification`; 310 stays `bad_number`. `stepAfterCollect` puts the new kind with the answers a collection never gives (`UNKNOWN`, reported); `stepAfterStatus`, with `WAIT`.
- 301 without IDOPER stays `not_sent`: `disbursement-rule.ts` reads it as unknown.
- A payout's IDOPER that is there but cannot be read (not a string, not a number) → `unknown`, whatever the code.
- A payout's answer is compared with what was asked (`MONT`, `BENO`): `accepted` with `mismatch`, which names the field, never its value.
- A status 403 naming no operation → `cancelled` with `unnamed`: final for a collection, not for a payout.
- `collect`, `status`, `balance`: every existing row of `normalise.spec.ts` unchanged.

## Collections: the only edits

1. `PaymentPoller.claim`: `AND "kind" = 'COLLECT'`.
2. `OperationBook.giveUpStaleSending`: `kind: 'COLLECT'`.
3. `OperationBook.lock`: null when `intentId` is null; the types follow.
4. `PaymentsService.duplicateFor`: the type of a nullable `intent`; same rows, same result.

`alert`'s list of codes grows. Proof that nothing else moved: every payment e2e file green with no assertion touched; `disbursements-collections.e2e-spec.ts` (AC 18); the migration test compares the old CHECKs, indexes and rows before and after; `git diff` shows no line in `payment-settlement.service.ts`, `duplicate-rule.ts`, `payer-number.ts`, `poll-schedule.ts`.

Why a second job rather than one poller: a slow payout read must not delay a reader's payment before the 15 minutes end.

## The simulated provider, `disburse`

By the last digit; no change to `collect`, `status` or `balance`.

| Digit | Answer |
|---|---|
| 0 and any other | 300, then 402, 400 |
| 1 | above 5 000 F: 311, capacity 5 000; else as 0 |
| 2 | 311, no capacity |
| 3 | 300, then 402, 403 |
| 4 | 300, then 402 for ever |
| 5 | 305 |
| 6 | 600, whatever is sent |
| 7 | 307 |
| 8 | 310 |
| 9 | timeout |

A payout inserted less than 10 min ago with the same number and amount: 600, whatever the digit, as MMGate does. It keeps test 4 honest.

## Doors for 08-06, 08-07 and 08-09

Since 01/01/2027 those stories are cut: what « 08-09 » answers below is **08-17**, « Relancer » and « Annuler » are 08-19 (payouts) and 08-20 (refunds). The rules do not change.

```ts
hooks.register(kind, {
  maySend(tx, { id, originId, msisdn, amountXaf }): Promise<boolean>,  // reads only, no lock
  settled(tx, outcome): Promise<void>,                                // writes its own rows and ledger lines; no network
});
// outcome: { id, kind, originId, amountXaf, paidXaf, unpaidXaf } &
//   ( { outcome: 'paid' } | { outcome: 'failed', reason } | { outcome: 'held', reason } )
```

One hook per kind, registered in `PaymentsModule.onModuleInit`; a second one throws. `held` may come several times, `paid` or `failed` once.

| Story | Calls | In its hook |
|---|---|---|
| 08-06 | `queue(tx, { kind: 'SHOP', originId: payout.id, … })` in the batch, with `PAYOUT_QUEUED`. Above `DISBURSEMENT_MAX_XAF` it queues that much and leaves the rest available. « Relancer » → `resume`; « Annuler » → `cancel`; the stopped gate → `gate()` gives `stopped`, `stopCode`, `stopId`, `stoppedAt`; `restart(actorId, reason, stopId)` takes the `stopId` the screen showed. `held` may say `ABOVE_DAILY_LIMIT`: resumed while still too big, it is held again. `held` `NOT_SENT` after a doubt, a part maybe paid: « Relancer » sends the rest only | `maySend`: shop not suspended, number still the active one. `paid`: `PAYOUT_SETTLED`. `failed`: `PAYOUT_SETTLED` for `paidXaf` if above 0, `PAYOUT_RETURNED` for `unpaidXaf`; `BAD_NUMBER` marks the number |
| 08-07 | `queue(tx, { kind: 'REFUND', originId: refund.id, … })`; another number or a new try → `queue` with `retryOf` and the unpaid part | `maySend`: the refund is still owed. `paid`: `REFUND_SETTLED`. `failed`: the refund keeps `unpaidXaf` in `REFUNDS_PENDING` |
| 08-09 | Writes the owner's answer on an `UNKNOWN` or `REQUIRES_REVIEW` operation (`SUCCEEDED` with its IDOPER, or `CANCELLED`), then `end(id)`: all paid, `SUCCEEDED`; else `HELD`, `NOT_SENT`, and nothing leaves until « Relancer » (the rest) or « Annuler ». Lists `UNKNOWN` and `HELD`. `DISBURSE` operations not final are the money in flight. With a mismatch, the two rules below | — |

Refusals of the doors (`DisbursementRefused.code`) the screens must read: `restart` throws `STOP_CHANGED` when a cause came after the stop shown (show the new one) and `NOT_BY_HAND` for the system; a retry (`queue` with `retryOf`) throws `MISMATCH` while the failed row has an unanswered mismatch.

08-09, a mismatch:

- **The real amount.** `SUCCEEDED` says the amount of the operation was paid, and that amount is frozen; `raw` keeps which field differed, never its value. When MMGate really sent another amount (50 000 F for 14 000 F), 08-09 books the difference in the ledger itself, from MMGate's records.
- **A waiting retry** of the same origin is `UNKNOWN`, with no operation or with pieces already paid: `cancel` refuses it (`NOT_CANCELLABLE`) and the database refuses a final status while `mismatch` is set. Once the column is cleared, the job makes it `HELD` (`NOT_SENT`), one « Relancer » from leaving. If the first payout did arrive, that pays twice: 08-09 cancels the retry (`cancel`) as soon as it is `HELD`, before any screen offers to resume it. The cancel tells the origin `failed` for an unpaid part MMGate may have paid: 08-09 books that too.

08-09, what it writes (review round 5):

- It finds the operations in doubt by their state, not by their disbursement's: the end that says « unknown » may not have run.
- In the transaction of its answer, a disbursement still `IN_PROGRESS` becomes `UNKNOWN` (`alertedAt` null), as `answerIn` does for a late answer; when it clears a mismatch, every disbursement of that origin still `IN_PROGRESS`. Without it, a `CANCELLED` whose `raw.kind` is `auth` or `duplicate` is queued again by itself, and so is the rest of a retry the mismatch had moved to `IN_PROGRESS`.
- It does not rewrite `raw`: a paid piece whose `raw.kind` is not `succeeded` is what keeps the rest from leaving.
- It never clears a mismatch while its operation is `ACCEPTED` or `PENDING`: the status read would then settle the piece as if nothing had differed, and the rest leave by itself.

To correct in 08-06's spec when it is planned: a stopped gate leaves the others `QUEUED`, not `HELD`; the pieces of 14 000 F are 5 000, 4 999, 4 001; a 600 waits 15 min; a 301 is unknown; its balance guard and `AuditEntry` of a stop are here.
08-07: with a paid part, `REFUND_SETTLED` comes once per disbursement, so its origin must be the disbursement, not the refund (08-04's « Origins » says the refund).

## Same files as 08-04 and 08-05

Additions only; the second to merge keeps both sides.

| File | 08-04 | 08-05 | 08-14 |
|---|---|---|---|
| `schema.prisma` | 3 models, relations on `ProviderOperation` | `PayoutNumber`, relations | 2 models; alone to change columns of `ProviderOperation` |
| `payments.module.ts` | imports `LedgerModule` | providers | providers |
| `payments-writes.spec.ts` | `OrderEscrow` | `PayoutNumber` | `Disbursement`, `MoneyOutGate` |
| `cron-lock.ts`, journal codes, messages, `env.ts`, `docs/deployment.md`, legal register, runbook | yes | yes | yes |
| `.dependency-cruiser.cjs` | widens | widens | **no change**: only `audit`, `common`, `prisma` are used |
| `payments/public/index.ts` | — | `payoutNumberReady` | 3 exports |

Migration: set its timestamp again just before the merge. If 08-04 is merged first, its foreign key to `ProviderOperation` changes nothing here. If its clean-up helper deletes operations, nothing here stops it.
The e2e replace `DisbursementHooks` by a recording one (`overrideProvider`, `register` ignored): they stay green once 08-06 and 08-07 register theirs.

## Texts

| Code | fr | en |
|---|---|---|
| `MONEY_OUT_STOPPED` (kind `payments`, by the system) | Envois d’argent arrêtés | Money going out stopped |
| `MONEY_OUT_RESTARTED` (kind `payments`, by the admin, with the reason) | Envois d’argent relancés | Money going out restarted |

`after`: `cause` (the stop code) and `operationId`. A `HELD` or a failure is journaled by the origin's hook, on the shop or the order.
Reports (`source: payment`): `MONEY_OUT_STOPPED_<CODE>`, `DISBURSEMENT_HELD`, `DISBURSEMENT_UNKNOWN`, `DISBURSEMENT_LATE`, `DISBURSEMENT_HOOK_FAILED`. Log lines name the disbursement by its id only.
« At once » for a `HELD` or an `UNKNOWN`: after the commit. For a stop, and for all of them after a crash: step (6), which reports when `alertedAt` is null or older than 24 h, then writes it. A new stop sets it to null.
`docs/ops/alerts.md`: tag `source:payment` and `errorCode` starting with `MONEY_OUT_` or `DISBURSEMENT_`, `environment:production`, **each event** (a second stop is not a « new » issue).

## Decisions

One reason each. « Assumption (owner absent 31/12) » = the prudent side was taken.

- **One operation at a time, pieces one after the other.** The amount left is then always known; an unknown piece blocks the rest.
- **Paid part computed, never stored**: a sum cannot disagree with itself. The trigger checks it at the end.
- **Pieces of different amounts**: two pieces of 5 000 F to one number would get a 600. Found while planning; 08-06's example was wrong. That a payout may arrive in several odd amounts: confirmed by the owner, 31/12/2026.
- **A gate rather than every row `HELD`**: one write stops all, one restarts all, and a crash cannot stop half.
- **A failed row is final, a retry is a new row**: the ledger's origins are unique per disbursement.
- **`maySend` before each piece**: a row may wait for days; its number may have changed.
- **No « already sent? » guess from `partner_ref`**: MMGate gives no route to search by it.
- Assumption (owner absent 31/12): an unknown answer stops everyone, not only its own row. During a breakdown at MMGate, each shop would otherwise become one more unknown to check by hand.
- After any stop, 305 and 307 included, money leaves again only when the owner restarts it by hand: confirmed by the owner, 31/12/2026.
- Assumption (owner absent 31/12): 301 without IDOPER is unknown, though 08-01 reads the same as « nothing sent » for a collection: there, a mistake costs a second request; here, a second payment.
- Assumption (owner absent 31/12): 302 to 306 hold the row and stop the gate, until MMGate says whose identification it is.
- Assumption (owner absent 31/12): a 600 without a known twin is unknown. The index says « re-queued »; this keeps it for the case we can explain.
- 500 000 F per disbursement (a constant and a CHECK, raised by a migration on purpose) and 1 000 000 F per 24 h (a variable): confirmed by the owner, 31/12/2026.
- Assumption (owner absent 31/12): 10 pieces, 6 refusals in 24 h, 15 min after a 600 (the epic said 10: MMGate says « about 10 »).
- Assumption (owner absent 31/12): numbers masked 30 days after the end for everyone, as 08-01 keeps a paid number 30 days after the handover.
- Assumption (owner absent 31/12): Sentry and the « Journal » are enough until 08-06 and 08-09 bring screens.

Taken after review round 1 (31/12):

- A 600 is explained by a request under 15 min old only: past MMGate's window, it repeats something we did not send.
- A « 403 » naming no operation is unknown for a payout (`normalise` marks it, the payout's book does not take it); collections keep 08-01's reading.
- An answer naming another amount or number than asked stops everything (`MISMATCH`), and is followed: never resent. A `MONT` or `BENO` that is absent says nothing; one that cannot be read, masked included, is a mismatch.
- Nothing leaves while an operation is `SENDING`, checked under the gate's lock: it covers the answer that could not be written and two instances.
- `Disbursement.alertedAt` says when each row was last reported; a new status clears it. `MoneyOutGate.alertedAt` is the stop's only.
- Past 24 h, 12 reads without any answer, 5 min apart, before review: counted in the operation's `raw`.
- A balance read answering 500 or 501 keeps the `AUTH` stop; the runbook says so.

Taken after review round 2 (31/12):

- A mismatch is a column, not a key of `raw`: `raw` is rewritten by every status read, a column only by the owner's answer. It is written on every row of the origin, so that a retry queued before it was learnt cannot pay the same sum again.
- One QUEUED or HELD when it is learnt goes `IN_PROGRESS`, and its end makes it `UNKNOWN` and tells its origin: one path for every case, and nothing queued keeps a mismatch.
- With a mismatch, « réussie » is `REQUIRES_REVIEW`, not a sixth status: the sum of `SUCCEEDED` operations stays what was surely paid as asked.
- 08-09, to answer such a row: write the operation's outcome, and set `mismatch` to null on every row of the origin, in one transaction. A 403 one is already `CANCELLED`: clearing the column makes it `HELD` (`NOT_SENT`).
- `stopId` rather than `stoppedAt`: two causes in one millisecond, or a serious one taking a benign one's place, must both change it.
- A masked number answers no `already`. For 08-06 and 08-07: they never `queue` again an origin ended more than 30 days ago.
- Reports are flushed outside any transaction: a slow Sentry must not hold the gate's lock.

Taken while building (31/12):

- A 600 is explained by a collection only when that operation is its intent's latest try: the intent keeps the number of the latest try only. Otherwise `UNKNOWN`: stricter than the plan.
- A `disburse` answer that says « duplicate » under a code other than 600, with no IDOPER, is `UNKNOWN`.
- A 403 read on an operation of an `UNKNOWN` disbursement fails it (`REFUSED`), as any 403: MMGate had accepted it.
- A second retry of one failed row throws, the same call included (AC 5).
- `REQUIRES_REVIEW` after 24 h makes the disbursement `UNKNOWN` but does not stop the gate: the plan stops it for an operation that becomes `UNKNOWN`. For the reviewer.
- A balance read with no answer, or one we cannot read, is a log line only; after 2 h the queued rows are reported `DISBURSEMENT_LATE`.
- A missing gate row cannot remember it was reported: the process does, so it is reported once per 24 h and per process.
- Besides `DISBURSEMENT_HOOK_FAILED`: `DISBURSEMENT_SEND_FAILED`, `DISBURSEMENT_END_FAILED`, `DISBURSEMENT_JOB_FAILED` for any other error; the alert rule's prefix covers them.
- `payments/public` also exports `DisbursementBook`, `DisbursementRefused` and `MONEY_OUT_CONFIG`: the crash e2e needs them and may not import `payments` internals.
- The migration e2e empties its scratch database (`DROP SCHEMA public CASCADE`) instead of dropping it.

Taken after review round 3 (31/12):

- Sentry's Dedupe integration is off for the whole API: it compares no tag, so two alerts of one kind were one. Every error is now sent each time it happens, not only when it differs from the one before. The SDK's buffer is 1 000 (64 by default): past it an event is dropped and `flush` still says true.
- A money report has a fingerprint: error type, code, then the disbursement id, else the operation id. Two payouts are two issues in Sentry; other reports keep Sentry's grouping.
- While `flush` says false, `remind` flushes again at each run and captures the same report again after 30 min. What is on its way is kept in memory (1 000 at most): a restart may say it once more.
- A piece that alone is above the day's limit holds its row (`ABOVE_DAILY_LIMIT`) without stopping the gate. It is held on the amount alone, whole when no 311 has given a capacity yet, though MMGate might have taken it in pieces. A row that only waits for the 24 h to free keeps the rule: everything stops.
- `MoneyOutGate.stopDisbursementId` names the row of the cause shown, so the alert and the journal line of a `CEILING`, `BALANCE` or `DAILY_LIMIT` say which one to cancel. A stop with no row (the balance read) names none.

Taken after review round 4 (01/01/2027):

- A hand is needed after any doubtful answer, also when the answer comes late and matches: an unknown disbursement with money left never sends again by itself. Its end is `HELD`, `NOT_SENT`, even after a paid piece (the owner's answer of 08-09, or an answer at last); while a late answer's piece that would not pay the rest is followed, it stays `UNKNOWN`. The safer side: « Relancer » or « Annuler » costs a click, a wrong send cannot be taken back.
- One limiter, in `SentryErrorReporter`: the same failure (type and library code, source, error code, job, step, row, top frame and first frame of our own) is sent once in 15 min, per instance, 1 000 remembered; a held one is logged. Never held: `MONEY_OUT_STOPPED_…`, `DISBURSEMENT_HELD`, `_UNKNOWN`, `_LATE`, `_MISMATCH`, `_MORE_WAITING`, `PAYMENT_ANSWER_LOST`, `_IDOPER_TAKEN`, `_SENDING_STALE`, `_REQUIRES_REVIEW`. `PAYMENT_POLL_FAILED` is held like any repeating failure.
- What is on its way (`remind`) is forgotten only once every mark is written: a database that refuses writes would else have the same money alerts captured at every run.
- `MISMATCH` takes the place of `UNKNOWN_ANSWER` on the gate, never the other way.
- `MONEY_OUT_DAILY_MAX_XAF=0` is refused at start: `MONEY_OUT=off` is the pause.

Taken after review round 5 (01/01/2027):

- A paid piece queues the next one only when a status read said it and the disbursement was never unknown. A late answer to an operation given up as unknown makes its disbursement unknown at once, before its end; an answer that says nothing more does not, so that the end still tells the origin.
- `REQUIRES_REVIEW` is the same doubt: the rule reads it as `UNKNOWN`, and nothing in this story moves an operation out of it. Only 08-09 will: a « paid » is held by the rule, a « not sent » by « Doors » only, since nothing on a `CANCELLED` operation says it was in doubt.
- The limiter stays on every source: it protects the quota the money alerts need. An `http` failure is also named by its route pattern (never the path, an id or a query), and the alert thresholds follow what the limiter lets through.

## Questions for the owner

1. The limits: 500 000 F per payment out, 1 000 000 F per 24 h? Recommended: yes at launch. **Yes, confirmed by the owner, 31/12/2026.**
2. After any stop (ceiling, balance, unknown answer), money leaves again only when you restart it? Recommended: yes. **Yes, confirmed by the owner, 31/12/2026.**
3. A shop may receive its payout in several parts of odd amounts (5 000, 4 999, 4 001) when MMGate's modem is short. Fine? Recommended: yes; the message (08-06) says it. **Yes, confirmed by the owner, 31/12/2026.**

## Security Questions (for the STRICT review)

- Is there one path, crash or race where `disburse` is called twice for the same money?
- Can a number or an amount change between `queue` and the call?
- Can money leave in production, or in development through MMGate, without `MONEY_OUT=on`?
- Can a hook that throws, or that is missing, lose an answer or let money leave?
- Can a number reach a log, Sentry, the journal, an error message (a Postgres one too) or `raw`?

## Test Plan

- **Unit:** rule (tables and sweep), `normalise`, config, simulated digits, source guards.
- **e2e** (`disbursements`): the job through `tick(clock)`; the provider spied to count calls and give the answers no digit gives.
- **Crash points:** each row of the table, by a provider or a hook that throws, a T2 that fails (`$transaction` made to fail), or the row put by hand in the state the crash leaves; then `tick` twice. Every test ends with: number of `disburse` calls, sum paid ≤ amount.
- **Races:** two T1 at once with the cron lock skipped; `queue` × 2; `cancel` against T1, `resume` against `cancel`, two T2' of one operation, a late answer against the stale sweep, a retry × 2: each with one transaction held open, no deadlock.
- **Migration:** scratch database, plain SQL; the rollback through `psql -f` without `ON_ERROR_STOP`, or, where `psql` is absent, the file sent as one simple query outside a transaction.
- **Break on purpose, and see a test fail:** the unique index dropped; trigger 1 dropped; `UNKNOWN` read as `QUEUED`; T2 and T3 merged; the gate not stopped on a 305; `maySend` not called; the kind filter removed from each job; the switch ignored; `asked` left empty in `nextPiece`.

## Acceptance Traceability

Test files: `apps/api/test/`; the unit specs are in `apps/api/src/payments/disbursements/`.

1. `disbursements.e2e-spec.ts::criterion 1: one operation, written SENDING before the only call, paid, told once`
2. `disbursements.e2e-spec.ts::criterion 2: asked once for one origin, one after the other or at once; another number or amount throws; rolled back, no row`
3. `disbursements.e2e-spec.ts::criterion 3: a wrong amount, number, operator or kind throws and writes nothing`; `migrations/disbursements.e2e-spec.ts::criteria 3 and 19: in plain SQL, nothing above the total, nothing asked twice, nothing changed`
4. `disbursements.e2e-spec.ts::criterion 4: a 311 with 5 000 for 14 000: pieces of 5 000, 4 999, 4 001, one after the other, paid once`
5. `disbursements.e2e-spec.ts::criterion 5: the third piece refused: FAILED with 9 999 paid; a retry pays the 4 001 left and nothing else`
6. `disbursements.e2e-spec.ts::criterion 6: a 311 with %s: 30 min later, not before; held at the 6th refusal until resume`
7. `disbursements.e2e-spec.ts::criterion 7: %s: unknown, everything stopped, and never called again`
8. `disbursements.e2e-spec.ts::criterion 8: a %i with three queued: one call, all stopped, one alert and one journal line; restarted, each sent once`; `disbursements.e2e-spec.ts::criterion 8: a bad token is seen by the balance read: no call, the same stop`
9. `disbursements.e2e-spec.ts::criterion 9: a 310 fails this one and the others go on; a 302 holds it and stops everything`
10. `disbursements.e2e-spec.ts::we know the request it repeats: sent again after 15 min, never with the confirmation`; `disbursements.e2e-spec.ts::%s: unknown, everything stopped` (under « criterion 10: a 600 »)
11. `disbursements.e2e-spec.ts::criterion 11: a %i that carries an IDOPER is followed to its end, never sent again`
12. `disbursements-crash.e2e-spec.ts::criterion 12` (one test per row of « What a crash leaves »); `disbursements-crash.e2e-spec.ts::an answer that cannot be written stops the sends: nothing leaves beside an operation left SENDING`
13. `disbursements-crash.e2e-spec.ts::criterion 13: races`
14. `disbursements.e2e-spec.ts::criterion 14: a settled that throws keeps the answer and moves nothing; 5 min later it commits once`
15. `disbursements.e2e-spec.ts::criterion 15: maySend says no before the first call, or between two pieces: held, the paid part said`; `disbursements.e2e-spec.ts::criterion 15: a maySend that throws sends nothing and is asked again 5 min later, holding up no other`
16. `disbursements.e2e-spec.ts::criterion 16: the day’s limit counts what was asked in 24 h; above it everything stops`; `disbursements-crash.e2e-spec.ts::the 24 h limit holds when runs cross: the second waits for the gate, and sends nothing`; `disbursements-crash.e2e-spec.ts::four runs at once, six of 300 000 F: never above 1 000 000 F`
17. `money-out.config.spec.ts::unset or blank: on in development and tests with the simulated provider, off in every other case`; `money-out.config.spec.ts::is read when the API starts: a wrong value stops it, naming the variable`; `disbursements.e2e-spec.ts::criterion 17: switched off, queue writes, nothing is sent, and what left is followed to its end`; `money-out.config.spec.ts::never above the 1 000 000 F written in the code: one zero too many is refused`
18. `disbursements-collections.e2e-spec.ts::criterion 18: the payment job reads and changes no payout, the payout job no collection`; `disbursements-collections.e2e-spec.ts::criterion 18: a stale call is given up by its own job only`. « Every existing payment e2e file passes »: `payments`, `payments-orange`, `payments-duplicate`, `mark-paid` were run here; `migrations/payments*` replay only the migrations before their own and were left to the full verify.
19. `migrations/disbursements.e2e-spec.ts::criterion 19: the rows, constraints and indexes of before are unchanged and valid`; `migrations/disbursements.e2e-spec.ts::criteria 3 and 19: in plain SQL, nothing above the total, nothing asked twice, nothing changed`
20. `migrations/disbursements.e2e-spec.ts::criterion 20: the rollback refuses while one disbursement exists, else removes all; the migration applies again`
21. `disbursements.e2e-spec.ts::criterion 21: no log line, report, journal line or raw holds a number; 30 days after its end, its last two digits` (its own scenarios, not every scenario of the other files)
22. `disbursements.e2e-spec.ts::criterion 22: what lasts is told at once, then once a day, until it is over`; `disbursements.e2e-spec.ts::one a dead process never reported is told at once, though another was told an hour before`; `disbursements.e2e-spec.ts::one already told as late is owed a new report as soon as it is held or unknown`; `disbursements.e2e-spec.ts::more than 100 waiting: the oldest are named first, the rest counted and named at the next run`; through the real SDK, `disbursements-alerts.e2e-spec.ts` (every report received, AC 8 and 22)

The spec's tables, the rows added by review round 1:

Added by review round 4: `disbursement-rule.spec.ts::unknown, then an answer at last that is followed`; `disbursements-crash.e2e-spec.ts::a late answer that matches, on a piece`, `::a retry with one piece paid, the mismatch then cleared`; `disbursements-alerts.e2e-spec.ts` (the limiter, through the real SDK); `error-reporter.spec.ts::SentryErrorReporter: the same failure is sent once in 15 min`; `disbursement-book.spec.ts`.

- A status 403 naming no operation: `disbursements.e2e-spec.ts::a status 403 naming no operation is no refusal: read again, unknown after 24 h, never paid again`; `src/payments/provider/normalise.spec.ts::a « refused » naming no operation says so: a payout does not take it as final (story 08-14)`
- No answer after 24 h: `disbursements.e2e-spec.ts::after a long stop of the API, one read without an answer gives nothing up: the answer that follows pays`; `disbursements.e2e-spec.ts::past 24 h, an hour of reads without any answer goes to the owner`
- Another amount or number answered: `disbursements.e2e-spec.ts::an answer naming %s: followed, reported, everything stopped, nothing sent again`; `disbursement-rule.spec.ts::another amount or number than asked: followed all the same, and everything stops`
- An IDOPER that cannot be read: `src/payments/provider/normalise.spec.ts::a payout’s %i beside an IDOPER nobody can read is not « nothing sent » (story 08-14)`

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

- **Stop money first:** `MONEY_OUT=off`, then wait until no `DISBURSE` operation is `SENDING`, `ACCEPTED` or `PENDING`. The old code does not follow them.
- **Code only:** then revert. The tables stay; the old code writes collections on the new schema.
- **Tables:** the rollback file, once the reverted code is up. One `DO` block, so a refusal changes nothing under a plain `psql -f`: `set_config('lock_timeout', '5s', true)`; lock the three tables; raise if `Disbursement` has one row (no override: it is the record of money sent); drop the three triggers, the two functions, the three CHECKs, `disbursementId` and `amountXaf`; `intentId` `NOT NULL` again; drop the two tables and two types; delete the `_prisma_migrations` row. After the first disbursement, correct forward.

## Review findings

### Round 1 — FAIL (money, Opus, full diff at b11fcceb, 31/12/2026)

- [x] P1-1 `apps/api/test/migrations/disbursements.e2e-spec.ts:118`, `apps/api/test/disbursements-collections.e2e-spec.ts:97` — since 08-03 was merged in, the migration spec cannot insert its `Order` (`commissionRateBps` null: AC 19, 20 and the SQL half of AC 3 unproven) and the « refund equal to a collection » test is red (the total now holds the reader's fee); the last test of that file passes for the wrong reason — fix: give the insert 08-03's five columns, take the refund amount from the `PaymentIntent` in both collection tests, rerun on the merged tree, correct the Result.
  - Done: the insert has 08-03's five columns, both refunds take the `PaymentIntent` amount; green on the merged tree.
- [x] P2-1 `payments/provider/normalise.ts` (`status`) — a 403 naming no operation is final (`FAILED/REFUSED`), so `retryOf` is accepted and the payout can be paid again — fix: an unnamed 403 is unknown for a payout, as an unnamed 400 already is; collections keep 08-01's behaviour.
  - Done: `normalise` marks a 403 naming no operation `unnamed`, the payout's book reads it as unknown; collections unchanged.
- [x] P2-2 `disbursement-rule.ts:27` (`TWIN_WINDOW_MS`), `disbursement-book.ts:241` — a 600 is explained by a request up to 1 h old, while MMGate's window is about 10 min: a 50 min twin gives `CANCELLED` then a second send — fix: 15 min, `UNKNOWN` beyond; spec AC 10 changes with it.
  - Done: 15 min; spec AC 10, the edge of the rule and the e2e say the same.
- [x] P2-3 `disbursement-book.ts:417-441` — one `alertedAt` for everything: a row that becomes `HELD` or `UNKNOWN` just before a crash, within 24 h of another report, stays unreported up to 23 h — fix: an `alertedAt` per row, or the gate's reset in the transaction that writes the state.
  - Done: `Disbursement.alertedAt`, cleared at each new status; migration amended.
- [x] P2-4 tasks.md `## Test Exemption` — does not name the renamed and widened guard test of `payments-writes.spec.ts:41`.
  - Done: row added in `## Test Exemption`.
- [x] P2-5 plan.md « Left open » — the unconfirmed assumptions (302 to 306 stop everyone, 6 refusals, 10 pieces, 30-day mask) are only prose — fix: a `## Human to-do` line.
  - Done: two `## Human to-do` lines in tasks.md (the assumptions, and `MONT`/`BENO`); launch checklist regenerated.
- [x] P3-1 `normalise.ts` `idoperOf` — a 305, 310 or 311 beside an unreadable non-empty IDOPER reads as « nothing sent » — fix: `unknown`.
  - Done: a payout's IDOPER that is there and cannot be read is `unknown`, whatever the code.
- [x] P3-2 the send loop — when the four write tries of an unknown answer fail, another payout can still leave until the 2 min sweep — fix: end the loop when `writeAnswer` gives up.
  - Done: nothing is taken while an operation is `SENDING`, checked under the gate's lock: the loop ends, and so do the next runs.
- [x] P3-3 an operation followed for more than 24 h goes to `REQUIRES_REVIEW` on one unreachable first read after a long stop of the API — fix: ask at least once with an answer before giving up.
  - Done: past 24 h, a read without any answer is retried 12 times, 5 min apart, before review.
- [x] P3-4 `money-out.config.ts` — `MONEY_OUT_DAILY_MAX_XAF` has no upper bound: one extra zero passes the owner's 1 000 000 F silently — fix: refuse above a constant to be changed in code.
  - Done: above 1 000 000 the API refuses to start.
- [x] P3-5 `remind` — 100 rows with no order: some may never be named — fix: oldest first, and count the rest.
  - Done: oldest first; past 100, `DISBURSEMENT_MORE_WAITING` with the count in the log, the rest named at the next run.
- [x] P3-6 `docs/ops/alerts.md` — `PAYMENT_ANSWER_LOST` and `PAYMENT_IDOPER_TAKEN` on a payout fall outside the « each event » rule.
  - Done: the « each event » rule also takes `PAYMENT_ANSWER_LOST` and `PAYMENT_IDOPER_TAKEN`; runbook rows.
- [x] P3-7 a balance read answering 500 or 501 stops everything as `AUTH`, and the runbook then points to the token — fix: its own reason, or a line in the runbook.
  - Done: runbook line under `MONEY_OUT_STOPPED_AUTH`; the code is unchanged.
- [x] P3-8 the amount and the recipient MMGate answers (`MONT`, `BENO`) are never compared with what was asked — fix: report a mismatch and stop the gate, never resend.
  - Done: gate stop `MISMATCH` and report `DISBURSEMENT_MISMATCH`; the operation is followed, nothing is resent; `raw` keeps which field only.
- [x] P3-9 no story test checks the 24 h limit under concurrency (four runs at once; the reviewer's probe passes today) — fix: add it; also match `provider['disburse']` in the write guard.
  - Done: two concurrency tests of the 24 h limit, both seen failing without the gate's lock; the guard also matches `['disburse']`.

### Round 2 — FAIL (money, Opus, full diff at 251c8dd1, 31/12/2026)

- [x] P1-1 `disbursement-book.ts` `writeStatus`, `disbursement-rule.ts` `nextStatus`, `disbursements.e2e-spec.ts:400` — after a `MISMATCH`, a 400 settles the disbursement as `paid`, the remaining pieces leave after a restart, and `raw` loses the evidence — fix: keep the mismatch on the operation across every status write; a 400 with a mismatch goes to `REQUIRES_REVIEW`, the disbursement to `UNKNOWN`, the origin is told `held`, no further piece until the owner answers (08-09); a 403 naming the operation may stay `CANCELLED`; correct the test, the spec table and the runbook; new tests: pieces plus `restart`, and the hook's outcome
  - Done: `Disbursement.mismatch` (on every row of the origin, a failed one and its retries), written with the answer, late ones included; a 400 is `REQUIRES_REVIEW`, a naming 403 `CANCELLED`, the disbursement `UNKNOWN`, origin told `held`; `raw` keeps the first answer and notes later reads in `read` (a later one in `late`); the insert trigger and the final guard refuse; test changed and new ones (pieces + restart, hook outcome, crashes, late).
- [x] P2-1 `docs/ops/backups.md` step 4, `docs/ops/runbook.md` — restoring a backup sends again every payout that left since — fix: a mandatory step before switching over (remove `MONEY_OUT`, stop the gate in the restored database, compare every operation since the backup with MMGate, then restart), and a launch checklist line before `MONEY_OUT=on`
  - Done: `backups.md`: `MONEY_OUT` removed before any restore, step 3 stops the gate in the restored database (`RESTORE`, the SQL run once on a local database, rolled back), step 7 compares with MMGate before any restart; runbook row; `## Human to-do` line and launch checklist.
- [x] P2-2 `disbursements.service.ts` `restart(actorId, reason)` — a double click or a stale page lifts a stop the owner never saw — fix: `restart` takes the stop that was shown and refuses when the current one is another
  - Done: `restart(actorId, reason, stopId)`: a newer cause or another stop throws `STOP_CHANGED`; `gate()` gives the `stopId`.
- [x] P2-3 `disbursement-book.ts` `stop()` — a second, more serious cause is lost when the gate is already stopped — fix: journal every cause; `UNKNOWN_ANSWER` and `MISMATCH` replace a benign code and clear `alertedAt`
  - Done: every cause is journaled and changes `stopId`; `UNKNOWN_ANSWER` and `MISMATCH` replace a benign code and clear `alertedAt`; neither replaces the other.
- [x] P3-1 `TWIN_WINDOW_MS` 15 min against MMGate's 10: between the two, a 600 may be blamed on the older twin and sent again — fix: 10 min window, the 15 min wait stays
  - Done: 10 min; the 15 min wait unchanged; spec AC 10 and the edge test follow.
- [x] P3-2 `queue` — 30 days after the end, another number with the same last two digits gets `already` instead of a throw (AC 2)
  - Done: a masked number compares with nothing: any repeated `queue` throws `ORIGIN_ALREADY_QUEUED` (spec « Asking »).
- [x] P3-3 `normalise.ts` `idoperOf` — `IDOPER: 0` is read as a real operation
  - Done: on a payout an `IDOPER` of zeros is `unknown` whatever the code, 600 included; collections unchanged.
- [x] P3-4 `remind` — `alertedAt` is committed while Sentry's send is still buffered: a crash silences that alert for 24 h
  - Done: marked only once `ErrorReporter.flush` answers (2 s at most), outside any transaction; else said again at the next run. A send Sentry refuses or drops still counts as done: the SDK does not say.
- [x] P3-5 no test for a late answer on an `ACCEPTED`, `PENDING` or `REQUIRES_REVIEW` operation: `answerIn` could overwrite its IDOPER
  - Done: tests for a late answer on `ACCEPTED`, `PENDING` and `REQUIRES_REVIEW`: the IDOPER stays, with or without a mismatch.
- [x] P3-6 `restart` accepts `SYSTEM_ACTOR_ID`
  - Done: `restart` refuses `SYSTEM_ACTOR_ID` (`NOT_BY_HAND`).

### Round 3 — FAIL (Opus, full diff at dcf19088, 31/12/2026)

- [x] P1-1 `common/reporting/{error-reporter,sentry-options}.ts`, `disbursement-book.ts` — Sentry's default deduplication drops an alert equal to the one before (tags are not compared): the second stop, every daily reminder and the second held or unknown payout never leave, yet are marked told; 08-01's alerts too — fix: the Dedupe integration off, a fingerprint of type, error code and operation or disbursement id, a test with the real SDK.
  - Done: `Dedupe` filtered out and `transportOptions.bufferSize` 1 000 in `sentryNodeOptions`, fingerprint [type, code, disbursement else operation id] on money reports, `disbursementId` tag. Sibling found and fixed: the SDK's buffer of 64 dropped the rest of a run's reports while `flush` said true (65 of 101 arrived). `disbursements-alerts.e2e-spec.ts`, real SDK: « a 307, restarted… », « a BALANCE stop, then a CEILING stop… », « three payouts held in one run… », « two payouts unknown after 24 h… », « story 08-01’s alerts too… », « 101 held at once… »; `error-reporter.spec.ts` « a money report is its own thing for Sentry… ». All six seen red before the fix; three red again with `Dedupe` put back.
- [x] P2-1 `disbursement-book.ts` `remind` — while the flush fails, every item is captured again every 15 s, with no limit (quota) — fix: flush again each run, capture the same item again only after 30 min.
  - Done: what is on its way is remembered (1 000 at most) and captured again after 30 min; marked told only after a flush. `disbursements.e2e-spec.ts` « while a report cannot leave: flushed again at each run, captured again after 30 min only », « one held in this run stays owed… »: red with the rule removed.
- [x] P2-2 `disbursement-book.ts` `takeNext` — a row whose next piece alone is above the daily limit stops the gate at every restart and nothing behind it leaves; neither stop names a row — fix: that row `HELD` with its own reason, the gate open; the disbursement in the alert and the journal; runbook for `CEILING` and `DAILY_LIMIT`.
  - Done: `HELD` / `ABOVE_DAILY_LIMIT`, gate open, no `disburse`; `MoneyOutGate.stopDisbursementId` and `disbursementId` in the journal line name the row of a stop; runbook. `disbursements.e2e-spec.ts`, « a payout too big to ever leave »: five tests; red with the hold removed (3), the `DAILY_LIMIT` or the answer's stop unnamed (1 each).
- [x] P3-1 plan.md « Doors », 08-09 — a real amount other than the one asked has no place — fix: say 08-09 books the difference.
  - Done: « Doors », 08-09, « The real amount ». Documentation only, no test.
- [x] P3-2 plan.md « Doors », 08-09 — once the mismatch is cleared, a waiting retry is `HELD`, one « Relancer » from paying twice — fix: say 08-09 cancels it.
  - Done: « Doors », 08-09, « A waiting retry ». The fix asked (cancel before clearing) cannot be done: `cancel` refuses an `UNKNOWN` row and the database a final status while `mismatch` is set; so: clear, `HELD`, cancel. `disbursements-crash.e2e-spec.ts` « as 08-09 will answer it… » proves that order.
- [x] P3-3 plan.md « Doors » — `restart` shown without `stopId`; `STOP_CHANGED` and `MISMATCH` not listed — fix: the table.
  - Done: the 08-06 row and « Refusals of the doors ». Documentation only, no test.
- [x] P3-4 tests — three rules no test holds (`remind` and the `stopId`, `remind` and the row's status, `keepMismatch` and `HELD` rows) — fix: one test each.
  - Done: `disbursements.e2e-spec.ts` « a cause that comes while the report is leaving… », « a row that moves while its report is leaving… »; `disbursements-crash.e2e-spec.ts` « learnt late on a failed one: its retry, held by then… ». Each red with its rule removed.
- [x] P3-5 `docs/ops/backups.md`, Neon's point in time — step 3 uses variables only set on the other path — fix: repeat the two `read` lines.
  - Done: the two `read` lines repeated for Neon's point in time. Documentation only, no test.

### Round 4 — PASS (Opus, full diff at f9266418, 01/01/2027)

- [x] P2-1 `common/reporting/error-reporter.ts`, `disbursement-job.service.ts` `step`, `disbursement-book.ts` `setAside` and `takeNext` — with Dedupe off, a failure that repeats can use up the Sentry quota and silence the money alerts (40 runs, 40 events; a send that cannot be set aside: 4 158 captures in one run) — fix: one limiter in the reporter, the same failure on the same row at most once per 15 min; the money alerts exempt; `takeNext` ends the run when the row could not be set aside.
  - Done: the limiter and its exempt list (« Decisions »); `takeNext` ends the run when `setAside` wrote nothing. Sibling found: `remind` forgot what was on its way before it marked it, so a database refusing writes had the exempt alerts captured at every run: forgotten only once marked. The `step` tag is added to the scrubber’s allowlist. `disbursements-alerts.e2e-spec.ts`, real SDK: « a step that fails 40 runs in a row… », « two failures that take turns… », « a send that throws and cannot be set aside… », the round 3 scenarios unchanged with the reporter’s clock frozen; `error-reporter.spec.ts` « SentryErrorReporter: the same failure is sent once in 15 min » (6); `disbursements.e2e-spec.ts` « a mark that cannot be written… ». Each red with its rule removed.
- [x] P2-2 `disbursement-rule.ts` `nextStatus`, plan.md « Doors » 08-09 — once a piece is paid, clearing a mismatch sends the remainder at once — fix: an unknown one with a paid last operation and money left is `HELD`, `NOT_SENT`: « Relancer » or « Annuler » decides.
  - Done: `HELD` / `NOT_SENT`, and « Doors » corrected. A late answer also moved an unknown one back to `IN_PROGRESS`, so it would still have queued the rest: it stays `UNKNOWN` while what is followed would not pay all that is left. `disbursements-crash.e2e-spec.ts` « a retry with one piece paid… » (case A), « a late answer that matches, on a piece… »; `disbursements.e2e-spec.ts` « the owner’s answer alone moves it on… » (case B); `disbursement-rule.spec.ts` « unknown, then an answer at last that is followed… ». Each red before the fix.
- [x] P3-1 `disbursement-book.ts` `stop` — a `MISMATCH` that joins an `UNKNOWN_ANSWER` stop is not shown, while the spec says it takes its place.
  - Done: `disbursements.e2e-spec.ts` « « another amount or number » takes the place of « nobody knows »… », red with the rule removed.
- [x] P3-2 `disbursements-alerts.e2e-spec.ts` — a flaky test: it expects events in capture order.
  - Done: compared sorted: `disbursements-alerts.e2e-spec.ts` « story 08-01’s alerts too… ». A flake: not seen failing.
- [x] P3-3 four rules no test holds: a piece exactly at the day's limit; `onTheirWay` cleared after a flush; the gate's key (stop time and code); the 1 000 bound.
  - Done: `disbursements.e2e-spec.ts` « a piece exactly at the day’s limit leaves… », « once the reports have left… », « while the reports cannot leave, a stop with another code, or the same code at another time… »; `disbursement-book.spec.ts` « 1 000 at most… ». Red with `>=`, the clear removed, the key without the time, without the code, the bound removed.
- [x] P3-4 `DISBURSEMENT_JOB_FAILED` without a row is one Sentry issue for every step — fix: the step's name in the fingerprint.
  - Done: the step is in the fingerprint, the limiter’s key and the `step` tag. `error-reporter.spec.ts` « a job’s step is in the fingerprint and a tag », `disbursements-alerts.e2e-spec.ts` « two steps that fail the same way… ». Red without it.
- [x] P3-5 the Sentry quota is only in prose — fix: a `## Human to-do` line.
  - Done: `## Human to-do` line and launch checklist. Documentation only, no test.
- [x] P3-6 `MONEY_OUT_DAILY_MAX_XAF=0` is accepted and holds every row — fix: refused at start.
  - Done: `money-out.config.spec.ts` « 0 is refused… », red with the check removed.

### Round 5 — PASS (Opus, changes since f9266418 at 84cf3886, 01/01/2027)

The fixes (19564f1c) were read in full by the orchestrator (Opus), who did not write them: no finding. The story is then merged with 15-12, 08-05 and 08-04, its migration renamed `20270101000000_disbursements` to sort after theirs.

- [x] P2-1 `disbursement-rule.ts` `nextStatus`, `disbursement-book.ts` `answerIn` and `end` — « after a doubt, nothing leaves by itself » read the doubt from the row's status, which `end` writes in a transaction of its own: while that failed, the rest left without « Relancer », once to someone already overpaid — fix: a paid last piece with money left is `HELD` / `NOT_SENT` when the row is `UNKNOWN` or no status read said it; a late answer to an `UNKNOWN` operation turns a row still `IN_PROGRESS` into `UNKNOWN`; « Doors » for 08-09.
  - Done: both, the second only when the answer moves the operation out of `UNKNOWN`; « Doors », « 08-09, what it writes ». `disbursements-crash.e2e-spec.ts` « a doubt the disbursement never said »: « a piece in doubt (its call was never answered)… », « a piece in doubt (MMGate answered 50 000 F for it…)… », « a late matching answer between the stale sweep and the end of the same run… », « the same late answer, the hook broken for an hour… » (to `HELD`, then « Relancer » sends the rest once); also « a piece under review after 24 h… » and « a late « nothing sent » inside the same window… ». All six seen red before the fix. « a late answer that says nothing more… » guards the narrowing: green before, red without it. `disbursement-rule.spec.ts` « a piece paid that no status read said (…) » (6 kinds, red before).
- [x] P3-1 `error-reporter.ts` `capture`, `docs/ops/alerts.md` — the limiter keeps the WhatsApp and « Pic d'erreurs » thresholds from being reached — fix, decided: the limiter stays on every source, the thresholds follow it.
  - Done: WhatsApp « more than 2 in 1 h », « Pic d'erreurs » « more than 5 in 10 min » for `binah-api` (`binah-web` has no limiter: 20 stays), runbook « Pic d'erreurs » step 2. The other rules of the file count no events. Documentation only, no test.
- [x] P3-2 `error-reporter.ts` `failureKey` — two callers that only return a Prisma promise share one key — fix, decided: the route pattern in the key of `http` failures.
  - Done: `ErrorContext.route`, set by the exception filter from the matched route. `error-reporter.spec.ts` « two routes that fail in the same place… »; `error-reporting.e2e-spec.ts` « a failure is named by its route pattern, never the path asked… ». Both red before. Two such callers on one route, or under one job or step, still share a key.
- [x] P3-3 plan.md state table — two rows contradict the code.
  - Done: the two rows, and the ones beside them that P2-1 changed. Documentation only, no test.
- [x] P3-4 `disbursement-book.ts` `remind` — one told in the run is captured again when a mark throws.
  - Done: the run's own are remembered before the flush and the marks. `disbursements.e2e-spec.ts` « one told in this run is remembered before its mark… », red before (2 captures).
- [x] P3-5 `takeNext` — a row that can be neither sent nor set aside blocks every payout — fix: one runbook line, no code.
  - Done: runbook, « L'argent ne sort plus ». Documentation only, no test.
