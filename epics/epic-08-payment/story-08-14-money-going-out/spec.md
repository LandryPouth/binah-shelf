# Story 08-14 — L'argent qui sort

## User Value

A shop's payout (08-06) and a reader's refund (08-07) both leave through MMGate's `disburse`. It has no idempotency key, no cancel, and no way back from a wrong number. This story builds the one door through which money leaves: asked once, written before each call, never sent again when nobody knows, never more than the total, stopped for everyone when something is wrong. Nobody sees anything yet: no route, no page. In production nothing can leave before the owner says so.

**Must land first:** 08-01 and 08-11 (landed). Not the ledger, not the verified number.

## Words

- **Disbursement**: one sum owed to one number, for one origin (a shop's payout, a refund).
- **Operation**: one call to MMGate (`ProviderOperation`, kind `DISBURSE`). A disbursement has one or more, one at a time.
- **Paid part**: the sum of its `SUCCEEDED` operations. **Unpaid part**: the amount less the paid part.
- **Gate**: one row in the database that says whether money may leave. **Stopped** = nothing leaves, for anyone.
- **Origin's hook**: what 08-06 and 08-07 register for their kind: `maySend` and `settled`.

## Requirements

### Asking

- `queue(tx, { kind, originId, operator, msisdn, amountXaf, retryOf? })`, in the caller's transaction. It writes one row and calls nobody.
- Once per `(kind, originId)`. The same call again answers `already`. The same origin with another number, operator or amount throws. Once the number is masked (30 days after the end), every call for that origin throws: whether it is the same number cannot be told.
- Refused, by a throw, before any write: a kind with no hook; an amount that is not a whole number from 1 to 500 000 F; a number that is not 9 digits starting with 6; an operator that contradicts the number's prefix.
- The amount, number, operator and origin never change afterwards. The database refuses it.
- After a failure, a new try is a new row, `retryOf` the failed one: same origin, the amount exactly its unpaid part, once per failed row.

### Sending

- One job, every 15 s, cron lock 18. One call at a time.
- Before each call, in one committed transaction: gate open, no other call `SENDING`, the day's limit, `maySend`, then the operation `SENDING` with its amount. An answer that cannot be written leaves its operation `SENDING`: nothing else leaves, and it is given up as unknown after 2 min.
- A second operation cannot exist while one is open, unknown or under review (unique index). The operations not cancelled can never exceed the total (trigger).
- Before the first call of a run, one read of `GET /v2/balance`: if MMGate does not answer, nothing is sent and nothing is lost.

### What each answer does

« Created » = money may move. Nothing is sent again unless the row says « sent again ».

| Answer to `disburse` | Operation | Disbursement | Gate |
|---|---|---|---|
| 300 with an IDOPER; 301 with one; any other code with one, except 600 | `ACCEPTED`, followed (reported unless 300 or 301) | `IN_PROGRESS` | — |
| the same, with a `MONT` or a `BENO` that is not what was asked | `ACCEPTED`, followed, reported; the mismatch is written on the disbursement | `IN_PROGRESS` while followed, then `UNKNOWN`: never settled, no other piece nor retry, until the owner answers (08-09) | stops: `MISMATCH` |
| 311, usable capacity | `CANCELLED` | `QUEUED`, now, by pieces: sent again | — |
| 311, no usable capacity | `CANCELLED` | `QUEUED`, in 30 min: sent again | — |
| 305 / 307 | `CANCELLED` | `QUEUED`: sent again once the owner restarts | stops: `CEILING` / `BALANCE` |
| 308, 309, `V2_TOKEN_*` | `CANCELLED` | `QUEUED`: the same | stops: `AUTH` |
| 302, 303, 304, 306 | `CANCELLED` | `HELD`, `IDENTIFICATION` | stops: `IDENTIFICATION` |
| 310 | `CANCELLED` | `FAILED`, `BAD_NUMBER` | — |
| 600, and we know the request it repeats | `CANCELLED` | `QUEUED`, in 15 min: sent again, never with the confirmation header | — |
| 600, and we know of none; or 600 with an IDOPER | `UNKNOWN` | `UNKNOWN` | stops: `UNKNOWN_ANSWER` |
| 400 `V2_BODY_INVALID`, 900 | `CANCELLED` | `HELD`, `INVALID_REQUEST` | — |
| 301 with no IDOPER, 500, 501, 300 with no IDOPER, any code beside an IDOPER that cannot be read or is 0, timeout, network, anything else | `UNKNOWN` | `UNKNOWN` | stops: `UNKNOWN_ANSWER` |

| Status read | Operation | Disbursement |
|---|---|---|
| 400 | `SUCCEEDED` | all paid: `SUCCEEDED`; else `QUEUED`, now, for the next piece; after a doubt (it was `UNKNOWN`), `HELD`, `NOT_SENT` |
| 403 naming the operation | `CANCELLED` | `FAILED`, `REFUSED` (the paid part is said) |
| 403 naming none | no change, read again, reported (as a 400 naming none) | no change |
| 401, 402 | `PENDING` | no change |
| 404, unreadable, no answer | no change, read again | no change |
| none of these after 24 h | `REQUIRES_REVIEW` | `UNKNOWN` |
| no answer at all after 24 h (the API was down, MMGate is) | read again every 5 min, 12 times, then `REQUIRES_REVIEW` | then `UNKNOWN` |

With a mismatch on the disbursement, its status read settles nothing: on a 400 the operation is `REQUIRES_REVIEW` (never counted as paid); on a 403 naming it, `CANCELLED`. Either way the disbursement is `UNKNOWN`, its origin told `held`, and it stays so after a `restart`, whatever a `resume`, a `cancel` or a retry asks. The answer that differed stays in `raw`. Learnt late, on an operation the answer can no longer move, it is kept all the same, and a waiting piece or retry of that origin never leaves.

### Pieces (311)

- After a 311 with a capacity, the next piece is the largest amount that: is at most the capacity; was never asked for this disbursement (MMGate answers 600 to the same number and amount); is at least 500 F; and leaves 0 F or at least 500 F.
- Pieces go one after the other: the next one waits until the last is `SUCCEEDED`. The amount left is computed from the paid part each time.
- After a doubt (an operation was unknown or under review, whether or not the disbursement says so yet), no piece leaves by itself: with money left it is `HELD`, `NOT_SENT`, until `resume` or `cancel`; also when the answer comes late and matches.
- No such amount, or more than 10 pieces foreseen: it waits 30 min, then the whole unpaid part is tried again.
- At the 6th refusal (311 or 600) within 24 h, it is `HELD`, `TRIES_EXHAUSTED`.

### Limits and switch

- 500 000 F at most per disbursement. 1 000 000 F at most in 24 h, all kinds together; above, the gate stops, `DAILY_LIMIT`. `MONEY_OUT_DAILY_MAX_XAF` may lower that limit: at 0 or above 1 000 000, the API refuses to start.
- A next piece that alone is above that limit would never leave: its disbursement is `HELD`, `ABOVE_DAILY_LIMIT`, its origin told; the gate stays open, `disburse` is not called for it and the others go on. Resumed while still above it, it is held again.
- `MONEY_OUT` = `on` or `off`. Unset: `on` only in development or tests **and** with the simulated provider; `off` in every other case. Off: `queue` still writes, statuses are still read, no `disburse` leaves.
- `MONEY_OUT=on` in production without `SENTRY_DSN`: the API refuses to start, since nobody would be told.

### Who is told

- No email address of the owner and no common « À traiter » list exist in the code. The smallest thing that reaches the owner today is Sentry, which emails; plus one line in the guichet's « Journal » when the gate stops or restarts.
- Told at once: a stop, a `HELD`, an `UNKNOWN`, a `MISMATCH`. Told again every 24 h while one of them lasts, or while something queued is more than 2 h late. Each disbursement is counted on its own; past 100 at once, the oldest are named and the rest counted, then named at the next run. It counts as told only once the report is no longer on its way (flushed within 2 s); until then it is flushed again at each run, and captured again after 30 min. A report the error service refused or never received is not detected.
- Every report about a disbursement names it by its id, and is its own issue in Sentry (error type, code, id). A stop caused by one disbursement names it in the report and the journal line.
- Every cause to stop is journaled. `UNKNOWN_ANSWER` and `MISMATCH` take the place of another code already shown, and are told again; `MISMATCH` also takes `UNKNOWN_ANSWER`'s, never the other way.
- The same failure is sent to Sentry once in 15 min, and logged each time; the money alerts above all leave.
- The gate restarts by hand only: `restart(actorId, reason, stopId)`, journaled, never the system. `stopId` is the stop the caller was shown (`gate()`), new at every cause: after a newer one, `restart` throws. 08-06 brings the button.

### Personal data

- The number is in `Disbursement` only: never in a log, Sentry, the journal, an error or `raw`. It is masked (`*******32`) 30 days after the end, for everyone. This needs no link to an account, so an account's deletion has nothing more to do.

## Acceptance Criteria

Numbers: shop 671 731 4xx (MTN), whole francs.

- [x] 1. Given a disbursement of 14 000 F, When the job runs until the end, Then one operation of 14 000 F was written `SENDING` before the only call, the disbursement is `SUCCEEDED`, `settled` was called once with `paid`, 14 000 paid, 0 unpaid.
- [x] 2. Given `queue` called twice for one origin, one after the other or in two transactions at once, Then one row exists and the second answers `already`; with 14 001 F or another number, it throws and the row does not move. Given a caller whose transaction rolls back, Then no row exists.
- [x] 3. Given 0, −1, 1.5, 500 001 F, a number of 8 digits, `+237671731430`, `222000000`, MTN for an Orange number, or a kind without a hook, When queued, Then it throws and nothing is written; 1 F and 500 000 F are accepted. In plain SQL, 0 and 500 001 F are refused by the database.
- [x] 4. Given a 311 with capacity 5 000 for 14 000 F, Then the calls are 14 000 (refused), 5 000, 4 999, 4 001; each piece starts after the one before is `SUCCEEDED`; the sum paid is 14 000; `settled` is called once.
- [x] 5. Given the same and the third piece refused (403), Then the disbursement is `FAILED`, `REFUSED`, with 9 999 F paid and 4 001 F unpaid, and nothing more is sent. When queued again with `retryOf`, Then only 4 001 F is accepted (14 000, 4 000 and a second retry of the same row throw), and 14 000 F are paid in all.
- [x] 6. Given a 311 with no capacity, or 499, Then the next call is 30 min later, not before; at the 6th refusal in 24 h it is `HELD`, `TRIES_EXHAUSTED`, and nothing leaves until `resume`.
- [x] 7. Given a timeout, a 500, a 501, a 301 or a 300 without an IDOPER, Then the operation is `UNKNOWN`, the gate is stopped, and 48 h of runs, a `restart` and a `resume` never call `disburse` for that disbursement again.
- [x] 8. Given a 305 or a 307 with three disbursements queued, Then one call left (none for a bad token: the balance read sees it first), the gate is stopped with its code, the three are `QUEUED`, one alert and one journal line exist. When restarted, Then each of the three is sent once.
- [x] 9. Given a 310, Then `FAILED`, `BAD_NUMBER`, 0 paid, and the others go on. Given a 302, Then this one is `HELD` and the gate is stopped.
- [x] 10. Given a 600 while another operation of ours, with an IDOPER, less than 10 min old, has the same number and amount, Then it is sent again after 15 min, without the confirmation header. Given a 600 with no such operation, or with an IDOPER beside it, Then it is `UNKNOWN` and the gate is stopped.
- [x] 11. Given an error code (500, 305) that carries an IDOPER, Then the operation is followed and the disbursement ends by its status; nothing is sent again.
- [x] 12. Given a crash at each point of plan.md's table, When the job runs again, Then the state is the one of the table, and no point leads to a second call.
- [x] 13. Given two instances whose cron locks both pass, Then each operation is called once. Given `cancel` and the job at once, Then either it was cancelled and nothing left, or it left and `cancel` is refused.
- [x] 14. Given `settled` that throws, Then the operation keeps its answer, the disbursement and the hook's own writes do not move, it is reported, nothing is sent; When it no longer throws, 5 min later, Then `settled` commits once.
- [x] 15. Given `maySend` that answers no, before the first call or between two pieces, Then nothing leaves and it is `HELD`, `ORIGIN_REFUSED`, with the paid part said. Given it throws, Then nothing leaves and it is tried 5 min later.
- [x] 16. Given 960 000 F sent in the last 24 h (a success, one in progress and one unknown), When 40 001 F is due, Then nothing leaves and the gate is stopped, `DAILY_LIMIT`; 40 000 F leaves.
- [x] 17. Given `NODE_ENV=production` with `MONEY_OUT` unset or `off`, or development with `PAYMENT_PROVIDER=mmgate` and `MONEY_OUT` unset, Then `disburse` is never called, `queue` writes, and an operation already sent is still followed to its end. Given `MONEY_OUT=yes`, Then the API refuses to start, naming the variable.
- [x] 18. Given collections and disbursements due at the same time, Then the payment job reads and changes no `DISBURSE` row, the new job no `COLLECT` row, and every existing payment e2e file passes with no assertion changed.
- [x] 19. Given `ProviderOperation` rows of before, When the migration runs, Then they are unchanged and valid. In plain SQL, an operation with both parents, with none, a `COLLECT` with a disbursement, a payout without an amount, a second open one, one above the total, a final one reopened, a changed amount or number, and a `SUCCEEDED` disbursement paid 13 999 of 14 000, are all refused.
- [x] 20. Given the rollback run by a plain `psql -f`, Then with one `Disbursement` row it refuses and changes nothing; with none it removes everything, collections stay, and the migration applies again.
- [ ] 21. Given every scenario above, Then no log line, report, journal line or `raw` holds a number; 30 days after its end a disbursement keeps the last two digits only, and an open one its whole number.
- [x] 22. Given a stop, a `HELD` or an `UNKNOWN` that lasts, Then it is reported at once, then once per 24 h, until it is over; also when the process died before the first report.

Ticked on 01/01/2027: each by the passing tests plan.md « Acceptance Traceability » names. Left open: 21, whose test reads the logs, reports, journal and `raw` of its own scenarios only, not of « every scenario above ».

## Edge Cases

- MMGate is down for hours: the balance read fails, nothing is sent, nothing becomes unknown. After 2 h the owner is told.
- A payout waits while the shop changes its number or is suspended: `maySend` (08-06) refuses it. The old number is never paid by surprise.
- An answer comes after its operation was given up as `UNKNOWN`: it is still written, and followed if it has an IDOPER.
- An IDOPER another operation already has: `UNKNOWN`, reported, gate stopped.
- The switch is turned on with rows waiting: they leave, within the day's limit. Turned off: what already left is followed.
- A refund equal to a payment received a few minutes ago may get a 600 (MMGate question 17): the collection is the known request, so it is sent again 15 min later.

## UX

None. No route, no page. Two journal labels.

## Out of Scope

The 10:00 batch, the 500 F minimum, « Relancer » and the messages (08-06); refunds (08-07); the ledger lines (08-06, 08-07, in their hook); the list of unknown operations and their resolution (08-09); real money.
