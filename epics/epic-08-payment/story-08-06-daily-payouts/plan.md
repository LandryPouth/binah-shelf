# Plan — Story 08-06

## Implementation Context

Files, API (`apps/api`):
- new `src/payments/payouts/{payout-rule,payout-batch.service,payout-hook,payout-notices,next-payout.service,next-payout.controller,next-payout.dto}.ts` (+ specs for the rule);
- `src/payments/payout-number.ts`: the query of `payoutNumberReady` moves, unchanged, into one private function with a `lock` flag; new `payableNumberNow(db, storeId)`, the same query without the two locks. **One text of the rule, two callers**;
- `src/payments/disbursements/disbursements.service.ts` (08-14's file): new `roomXaf(db)`, reads only;
- `src/payments/{payments.module,payments-writes.spec}.ts`, `public/index.ts` (the batch, for the e2e);
- `src/notifications/notifications.service.ts` (two kinds), `src/common/phone-messages/{whatsapp-message-sender,meta-constants}.ts` + spec;
- `src/common/cron-lock.ts` (`PAYOUT_BATCH: 19`), `common/config/env.ts`, `.env.example`, `vitest.config.e2e.ts`;
- `src/admin/journal-kinds.ts`, `packages/shared/src/audit.ts`;
- `prisma/schema.prisma`, two migrations, two rollbacks;
- `docs/legal/registre-des-traitements.md` (« Numéro de versement » gains `Payout`), `docs/deployment.md`, `docs/ops/runbook.md`;
- `test/payouts.e2e-spec.ts`, `test/payouts-races.e2e-spec.ts`, `test/migrations/payouts.e2e-spec.ts`, `test/fixtures/ledger-world.ts`; OpenAPI regenerated.

Web (`apps/web`): `app/[locale]/(seller)/seller/money/page.tsx`, new `components/seller/money/next-payout.tsx`, `lib/seller-money-server.ts`, `messages/{fr,en}.json`.

Search anchors: `payoutNumberReady`, `Disbursements.queue`, `DisbursementHooks.register`, `balanceOf`, `databaseNow`, `withCronLock`, `ownApprovedOrSuspendedShop`, `PAYOUT_NUMBER_CHANGING` (every place a notification kind is declared).

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a route that queues; `retryOf` (this story never uses it); a lock in `maySend`; a provider call; a stored balance; a second writing of « which number is payable »; a write in `PayoutNumber`.

## Model

```prisma
enum PayoutStatus { QUEUED HELD UNKNOWN PAID FAILED }

/// One sum for one shop and one day (story 08-06). Written by `payments` only.
/// @personal
model Payout {
  id              String       @id @db.Uuid        // chosen by the batch: the disbursement's originId
  storeId         String       @db.Uuid            // Restrict
  day             DateTime     @db.Date            // in Douala
  amountXaf       Int
  payoutNumberId  String       @db.Uuid            // Restrict; the digits are in 08-05's row and 08-14's
  disbursementId  String       @unique @db.Uuid    // Restrict; the origin of its three ledger entries
  status          PayoutStatus @default(QUEUED)
  reason          String?      // 08-14's code, when HELD or FAILED
  paidXaf         Int          @default(0)          // written at the end only
  numberClearedAt DateTime?    // 08-19: the owner says a refused number is good
  createdAt       DateTime     @default(now())
  endedAt         DateTime?
  @@unique([storeId, day])
  @@unique([storeId], map: "Payout_one_unfinished", where: raw("\"status\" IN ('QUEUED', 'HELD', 'UNKNOWN')"))
  @@index([storeId, createdAt])
  @@index([status, createdAt])
}
```

Migrations, each after the last merged one (set the timestamp again just before the merge):
1. `20270101100000_payouts`: the table, `SET lock_timeout = '5s'` first. CHECKs: amount 500 to 500 000; `reason` set exactly when `HELD` or `FAILED`; `endedAt` set exactly when `PAID` or `FAILED`; `PAID` ⇒ `paidXaf = amountXaf`; `FAILED` ⇒ `0 ≤ paidXaf < amountXaf`; else `paidXaf = 0`; `numberClearedAt` only on `FAILED` / `BAD_NUMBER`. One `BEFORE UPDATE` trigger, `Payout_frozen`: shop, day, amount, number, disbursement and `createdAt` never move; a final row changes `numberClearedAt` only. `search_path` ends with `pg_temp`, as 08-04's functions.
2. `20270101100100_payout_notifications`: `ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS` `PAYOUT_SENT`, `PAYOUT_NUMBER_REFUSED` (apart: a value cannot be used in the transaction that adds it).

`500 000` is also `DISBURSEMENT_MAX_XAF` (08-14): a unit test holds the two equal.

### States

| From | To | When | Ledger |
|---|---|---|---|
| — | `QUEUED` | the batch | `PAYOUT_QUEUED` |
| `QUEUED`, `HELD`, `UNKNOWN` | `HELD` / `UNKNOWN` | hook `held` | — |
| `HELD` | `QUEUED` | 08-19, « Relancer » | — |
| `UNKNOWN`, `HELD` | any of the lines below | 08-17's answer, through the same hook | as the line |
| `QUEUED`, `HELD`, `UNKNOWN` | `PAID` | hook `paid` | `PAYOUT_SETTLED` |
| `QUEUED`, `HELD`, `UNKNOWN` | `FAILED` | hook `failed`, also from 08-19's « Annuler » | `PAYOUT_SETTLED` if a part was paid, `PAYOUT_RETURNED` |

`HELD` → `PAID` is real: an answer that comes late. So the hook accepts any unfinished state. On a final row it throws.

## The batch's transaction

`payoutNumberReady` (the shop's advisory lock, then `Store` `FOR SHARE`) → `Store` `FOR NO KEY UPDATE` → reads → `queue()` → `Payout` → ledger → commit, where the database checks that the shop does not go below 0.

- The second lock **raises** the first from SHARE to NO KEY UPDATE. Two batches of one shop cannot both hold SHARE and both raise: the advisory lock lets one in at a time. A suspension already waiting does not block the raise (Postgres skips the queue for a transaction that already holds the row). Both are in the races' tests.
- `queue()` must answer `queued`. `already` cannot happen with a new id: throw.
- `P2002` on `(storeId, day)` or on `Payout_one_unfinished`: another batch was first. Rolled back, disbursement included; not an error.
- `roomXaf` is read without the gate's lock. A refund queued in the same instant may use the same room: the 10 % kept covers it, and 08-14's own limit, under the gate's lock, is the one that counts.

`roomXaf(db)` = the limit read at start, less Σ `DISBURSE` operations not `CANCELLED` of the last 24 h, less Σ over the disbursements `QUEUED` or `IN_PROGRESS` of (amount − its operations not `CANCELLED`, whatever their age). It counts both kinds. Not `HELD` nor `UNKNOWN`: nothing of them leaves by itself, and once the owner sends one again it is `QUEUED` and counted. The 90 % is the batch's, in `payout-rule.ts`, rounded down.

### At the same time

| Meets | What it locks | Result |
|---|---|---|
| A second batch, same shop | advisory lock | It waits, then finds today's payout |
| A number typed, confirmed, cancelled, blocked (08-05) | advisory lock, `PayoutNumber` | Before: the batch reads the new state. After: `maySend` says no, `HELD` |
| Suspension | `Store` `FOR UPDATE` | Before: null, nothing. After: `maySend` says no |
| Account deletion | advisory lock, `User`, … | Same order: one waits |
| Release (08-13) | order, escrow, ledger (key share on `Store`) | No conflict with NO KEY UPDATE. Its money is read if committed, else paid the next day |
| Settlement, checkout | `Store` `FOR SHARE` after the order or the copies | The batch waits for them, or they for it. The batch holds nothing they want but that row |
| The shop's own writes (« Accepter », stock, settings) | `Store` `FOR SHARE` (settings: `FOR NO KEY UPDATE`) first | The same. The batch takes no order, no copy |
| First refund (08-07) | order, `Store` `FOR SHARE`, refund, ledger | The same. Before the release a refund takes held money, never `SHOP_AVAILABLE` |
| 08-14's job, T1 | gate, disbursement, then `maySend` (no lock) | The row is not committed yet: not seen |
| 08-14's job, T3 | disbursement, hook: `Payout`, ledger (key share on `Store`) | No cycle: the batch never waits for an existing disbursement |
| Two hooks of one payout | disbursement | 08-14 calls them one after the other |

The hook takes: the disbursement (held by 08-14) → its `Payout` `FOR UPDATE` → ledger → outbox row → journal. It does not lock `Store` and does not write `PayoutNumber`.

### What a crash leaves

| Crash | Left | Next |
|---|---|---|
| Between two shops | those committed | the next pass takes the others |
| Before a shop's commit | nothing: no disbursement, no payout, no entry | the next pass |
| After it, before the send | all four rows | 08-14's job sends |
| During the send | 08-14's table | never sent twice |
| In the hook, before T3's commit | nothing of the end; the operation keeps its answer | 08-14 calls the hook again |
| After T3's commit | all of it | the WhatsApp row leaves with the minute's sweep |
| API down from 10:00 to 11:50 | nothing | the next day; the shop reads the new date |

## The shop's view

`next-payout.service.ts` reads, without a lock, `balanceOf`, the last rows of `Payout`, `payableNumberNow`, the gate. The order of the states is one pure function (`payout-rule.ts`), tested as a table. Any shown number comes from `maskedNumber`. `/seller/money` is a placeholder today: this story replaces it with its component alone. If 08-10 merged first, the component goes on its page.

## Messages

- `PAYOUT_SENT` and `PAYOUT_NUMBER_REFUSED` are outbox rows written by the hook (`notify(tx, …)`). `settled` cannot return an after-commit call: the sweep sends them within about a minute.
- They go to the number the shop's owner said yes for (its account's), under the switch « Suivi de commande sur WhatsApp », never to the payout number: after a theft, the right owner then reads where the money went.
- Parameters are read again at send time from the payout's id: amount paid, masked number, « en 1 envoi » / « en 3 envois » (operations `SUCCEEDED`).

## Decisions

« Assumption (owner absent, 01/01/2027) » unless said.

- **Split**: 08-06 pays; 08-19 is the owner's desk. Together about 2 200 lines without tests, above the 1 500 of one careful review. Here about 1 250. Each is useful alone.
- **One payout per shop per day, 500 000 F at most.** The other way, several rows the same day, gives one shop more than half of the day's 1 000 000 F and breaks « one per day » (decision 6, rule A9).
- **A failed payout is not retried; the next batch pays it.** The old spec queued the same `Payout` again. Its money is already available and may have left with the next batch: 08-04 had to write a whole rule against paying twice. Without this door the danger does not exist. Cost: a day at most. « Relancer » stays for a held payout (08-19).
- **A refused number is read from the last payout, not written on `PayoutNumber`.** The old spec marked it `NEEDS_OWNER`: 08-05 has no such move for an active number, and the hook would write it without the shop's lock first.
- **One unfinished payout blocks the next ones.** A shop never has two sums in the air. Prudent side.
- **10 % of the day's limit kept for refunds.** Otherwise one refund after a full batch stops everything until the owner restarts it.
- **The balance guard before the batch goes.** 08-14 reads the balance before it sends and stops everyone on a 307. A second check here could disagree with it.
- **`PAYOUT_MIN_XAF` and `PAYOUT_HOUR` are constants.** They are the owner's decision 6, not a setting. `PAYOUT_BATCH_ENABLED` stays, for the rollback.
- **« Versements suspendus » as a switch of its own goes.** Two doors exist: suspend the shop (10-03), block its number (08-05).
- **« Until the owner decides » for a suspended shop = reinstate it.** The money waits. Paying a shop that stays suspended is not built: question for the owner in tasks.md.
- From 08-14: the others stay `QUEUED` on a stop, not `HELD`; the parts of 14 000 F are 5 000, 4 999, 4 001; a 600 waits 15 min.
- 500 F exactly is paid (decision 6: minimum 500), against the old « ≤ 500 ».
- 09-06's payout half is absorbed here.

Found while building (01/01/2027), against the merged code of 08-14:

- `roomXaf(db, now, limitXaf)`: the batch passes 90 % of the day's limit, rounded down. Same figure as above.
- 08-14 can also hold for `ABOVE_DAILY_LIMIT`, and gives `UNKNOWN` for a mismatched answer: the hook writes `HELD` or `UNKNOWN` from what it is told.
- **For 08-19:** `Disbursements.resume` calls no hook. « Relancer » must set the `Payout` back to `QUEUED` in the same transaction, else `maySend` refuses and it is held again.
- `maySend` compares the amount too.
- `shopsWithAtLeast` is new in `ledger/public`: payments reads the ledger only through it.
- A pass also checks the database's Douala hour (10:00 to 11:59). The pause is read once, at the start of a pass: a gate stopped in the middle leaves the remaining shops queued, not sent.
- The journal lines carry `cause` (not `reason`), as `MONEY_OUT_STOPPED` does. A deleted owner gets no message.
- `ErrorContext` gains `storeId`, so a failed shop is named in the alert and two shops are not one report.
- « Mon argent » keeps the page's title « Votre argent »; « Prochain versement » is its section, so 08-10 can put its list under it. English writes « 500 FCFA », as its other prices. The « rest leaves the next day » line takes its figure from the payout.
- `.dependency-cruiser.cjs`: the payouts' e2e world may import the WhatsApp sender's port, as the other e2e files that read messages.

Assumptions (owner absent, 01/01/2027), nothing irreversible built on them: a shop's first number is paid at once (the 72 h live in 08-05); one payout per shop per day, 500 000 F at most; a shop suspended for good keeps its money until reinstated.


Review round 1 (01/01/2027):

- `roomXaf` is one SQL statement: one snapshot, so a send committed meanwhile is never counted by neither read. It now takes `$queryRaw`.
- One payout is `min(500 000, floor(90 % of the day's limit))`. Under 500 F nothing is queued, `PAYOUT_BATCH_LIMIT_TOO_LOW` is reported at each pass and the shop reads `PAUSED`. The owner's limits do not change.
- `OWING` comes before `SUSPENDED`; only `OWING` drops the minus sign on the page.
- A refused number is its digits, not its row (`maySend` still compares both). One rule, `numberRefused`, for the batch and the view.
- New state `WAITING` for a queued payout no send can take; `PAYOUT_BATCH_ENABLED=false` alone leaves it `SENDING`, since it stops no send.
- `PLANNED` keeps today's 10:00 until the 11:50 pass; past 10:00 the page says today or tomorrow, as the room may make it wait.
- A refused number with a scheduled replacement reads `NUMBER_LATER`.
- A shop skipped for lack of room has no guaranteed turn: « oldest due first » needs the date each balance passed 500 F. The runbook says so instead.

Review round 2 (01/01/2027):

- *(Replaced by round 3's rule.)* **Refines the spec's batch step 5** (« the next shop is tried »): that stays for a shop whose money is due today. A shop without room whose money was already due (500 F available at the previous day's 11:50 pass, and no payout that day) ends the pass: nothing behind it is queued, so the room that frees itself is its own. Cost: a day where less than the room leaves, and large daily refunds can hold every shop behind one large payout; `PAYOUT_BATCH_WAITING` says it at each 11:50.
- « Already due » is read from the ledger as it stood then (`balanceOf(…, until)`), not stored. A shop not payable the day before (number waiting, batch stopped) counts as due too: prudent side.
- `PAYOUT_BATCH_WAITING` (with `storeId`) is reported for every shop without room at the last pass, first day included.
- The gate and the switches are read again before each shop.
- New state `NUMBER_PENDING` (a replacement typed, not confirmed); new `sentXaf` in the shop's view (what of the payout under way was confirmed).

Review round 3 (01/01/2027), **the queue's rule**, which replaces round 2's:

Shops are taken by their latest payout, oldest first. One that fits is paid. One that does not fit and is due since today only is passed over. One **overdue** (500 F available at yesterday's 11:50, no payout yesterday):

1. waits, and the pass ends there, while the 11:00 pass will have more room for it (yesterday's sends leave the window);
2. else takes the room that is left, and the pass goes on, if it is 500 F or more **and at least half of what it could get with no other payout in the window** (`min(its amount, 90 % of the limit − refunds)`);
3. else the pass ends there.

Two changes to the orchestrator's rule (« from 11:00, whatever is left from 500 F »), which fails with several large shops. Sends made at 11:01 are still in the window at the next day's 11:00: what is left then is a few thousand francs, and that is the large shop's one payout of the day. Simulated, 5 shops at 500 000 F a day, default limit: payouts of 2 000 F; with « half », never under 371 000 F, and 12 % more leaves a day. And the order reads the latest payout **whatever its end**, a shop never paid counting from its first number: a shop whose payouts all end « failed » after a part (P4), or a new large shop every day, stayed first for ever (limit 500 000: the others waited the 100 days simulated; now 3 days behind the first, and behind a finite list with the second).

Why nobody freezes the others: an overdue shop ends the pass only when yesterday's sends are about to leave, or when other payouts hold more than half of what the refunds leave. Nothing behind it is queued meanwhile, so within 24 h those sends leave the window and it is paid. Under saturation the sends drift by 10 minutes a day, and about one day in 12 (in 6 when it must wait for 11:00) nothing leaves: never two in a row in any simulation.

Why nobody waits for ever: once paid, or refused, a shop goes behind all those waiting. Those ahead of it are a finite list, and each passes once.

| Case | What happens |
|---|---|
| Default limit, small shops refill the window | the large shop ends the 10:00 pass, paid in full at 10:10 |
| Limit 500 000 or 100 000, a small refund each day | no full room ever: it takes 445 000 or 89 000, then goes last; the small ones are paid that day or the next |
| 405 000 F of refunds a day | the same: 495 000 F. Refunds are never waited for, except one that leaves before 11:00 |
| Several large overdue shops | 500 000 then 400 000 the same day (default), one a day (limit 500 000), each in turn |
| A shop larger than the limit | 90 % of the limit at most at each turn, in several days |
| Refunds alone leave under 500 F | nobody can be paid: `PAYOUT_BATCH_WAITING`, raise the limit |

- The wait is bounded by the queue, not short: money due above the limit every day makes everyone wait longer. Only the limit answers that.
- `PAYOUT_BATCH_WAITING` is said once a day and per shop: at the last pass, or at the next pass that runs when the day before had none. The process remembers it; a restart may say it once more.
- A payout can now be less than the amount announced: `PLANNED` says under the figure that on busy days all or part may wait, and `amountXaf` is « the most ». What was sent is read on `last` and in the WhatsApp, as before.

## Two stories at once (08-07)

08-06 and 08-07 can be coded at the same time; either merges first. Neither calls the other.

| File | Both | The second to merge |
|---|---|---|
| `schema.prisma`, migrations | add their models | keeps both; sets its timestamps again, after the other's |
| `payments.module.ts`, `public/index.ts`, `payments-writes.spec.ts` | add | keeps both lists; two `hooks.register`, one per kind |
| `notifications.service.ts`, `whatsapp-message-sender.ts`, `meta-constants.ts` and its spec | add kinds and templates | keeps both |
| `cron-lock.ts` | 19 here, 20 there | keeps both |
| `journal-kinds.ts`, `shared/audit.ts`, `messages/*.json`, `env.ts`, register, runbook | add | keeps both |
| `test/fixtures/ledger-world.ts` | **meet**: the line « cash », the list of accounts, the origins | cash = successes − payouts confirmed − refunds sent; adds its term |
| OpenAPI file and client | generated | generates again, never merged by hand |

`roomXaf` already counts both kinds: nothing to do there.

## Screens

390 px and 1440 px, `/fr` and `/en`. Amounts in tabular figures, by `format.price`.

| State | fr | en |
|---|---|---|
| Title | Prochain versement | Next payout |
| `PLANNED`, figure | {amount} | {amount} |
| `PLANNED`, line | {day} à 10 h, sur le {number}. | {day} at 10:00, to {number}. |
| more than 500 000 F | Le reste part les jours suivants : 500 000 F au plus par jour. | The rest leaves on the following days: 500,000 F a day at most. |
| `PLANNED`, always | Les jours chargés, tout ou partie peut attendre les jours suivants. | On busy days, all or part of it may wait for the following days. |
| `SENDING` | {amount} en cours d’envoi vers le {number}. | {amount} on its way to {number}. |
| `WAITING` | Votre versement de {amount} vers le {number} attend : les versements sont en pause. Votre argent reste à vous. | Your payout of {amount} to {number} is waiting: payouts are paused. Your money stays yours. |
| `PLANNED`, past 10:00 | Aujourd’hui avant 12 h, sinon demain à 10 h, sur le {number}. | Today before 12:00, or else tomorrow at 10:00, to {number}. |
| `CHECKING` | Votre versement de {amount} est en cours de vérification. Votre argent est suivi, rien n’est perdu. | Your payout of {amount} is being checked. Your money is tracked, nothing is lost. |
| `BELOW_MIN` | {amount} disponibles. Un versement part à partir de 500 F. | {amount} available. A payout leaves from 500 F. |
| `OWING` | À rembourser : {amount}, déduits de vos prochaines ventes. | To pay back: {amount}, taken from your next sales. |
| `NO_NUMBER` | {amount} disponibles. Ajoutez votre numéro de versement pour les recevoir. | {amount} available. Add your payout number to receive it. |
| button | Ajouter un numéro | Add a number |
| `NUMBER_LATER` | {amount} disponibles. Votre numéro pourra être payé à partir du {date} à {time}. | {amount} available. Your number can be paid from {date} at {time}. |
| `NUMBER_REFUSED` | {amount} disponibles. L’opérateur a refusé le {number} : vérifiez-le ou changez-le. | {amount} available. The operator refused {number}: check it or change it. |
| button | Voir mon numéro | See my number |
| `NUMBER_PENDING` (button « Voir mon numéro ») | {amount} disponibles. Votre numéro {number} attend encore sa confirmation. | {amount} available. Your number {number} is still waiting to be confirmed. |
| `SENDING`, `WAITING`, `CHECKING`, a part already sent | Dont {amount} déjà envoyés. | {amount} of it already sent. |
| `SUSPENDED` | {amount} gardés. Les versements reprennent quand votre boutique est réactivée. | {amount} kept. Payouts start again when your shop is reinstated. |
| `PAUSED` | {amount} disponibles. Les versements sont en pause ; votre argent reste à vous. | {amount} available. Payouts are paused; your money stays yours. |
| `last`, paid | Dernier versement : {amount}, le {date}. | Last payout: {amount}, on {date}. |
| `last`, failed | Le versement du {date} n’est pas passé. {amount} sont de nouveau disponibles. | The payout of {date} did not go through. {amount} is available again. |
| `last`, failed with a part | {paid} envoyés le {date}. Les {amount} restants sont de nouveau disponibles. | {paid} sent on {date}. The remaining {amount} is available again. |
| could not be read | Impossible de lire votre prochain versement. Réessayez. | Your next payout could not be read. Try again. |
| WhatsApp `payout_sent` | Versement envoyé : {1} vers {2}, {3}. | Payout sent: {1} to {2}, {3}. |
| {3} | en 1 envoi / en {n} envois | in 1 transfer / in {n} transfers |
| WhatsApp `payout_number_refused` | L’opérateur a refusé votre numéro de versement {1}. Votre argent reste disponible. Vérifiez votre numéro : {2} | The operator refused your payout number {1}. Your money stays available. Check your number: {2} |
| Journal `PAYOUT_SENT` | Versement envoyé à la boutique | Payout sent to the shop |
| `PAYOUT_FAILED` | Versement refusé, argent rendu à la boutique | Payout refused, money back to the shop |
| `PAYOUT_HELD` | Versement en attente d’une décision | Payout waiting for a decision |

`{day}`: « Demain », « Aujourd’hui » (before 10:00), else the date. Journal lines are kind `payments`, on the shop, with the payout's id, the amounts and the reason; never a number.

## Security Questions (for the STRICT review)

- Can one shop's money leave twice: two batches, a failed payout and the next day's, a late answer after a cancel?
- Can money leave to a number the shop no longer has, or to a suspended shop?
- Can anyone start a payout, or choose its amount or its number?
- Can the hook book something else than what MMGate confirmed?
- Can a whole number reach the API's answer, a log, the journal or a message?

## Test Plan

- **Unit:** amount and room (P5, P6, P9 to P11), the states of the shop's view (every pair, for the order), the next 10:00 (23:59 and 00:01 in Douala).
- **e2e:** criteria 1 to 13, 15, 18, 20. The batch is called with a clock offset, as 08-14's `tick(clock)`. Releases are posted by the test through the ledger, not by 08-13. The −3 000 F of P7 is a `REFUND_OWED` posted by the test on a second order of the same shop.
- **Races (14), each with a transaction held open:** two batches; suspension before and after the first lock, with a third session sharing the shop's row; number cancelled; account deleted; a settlement; `cancel` of 08-14 against T1.
- **Migration (17):** plain SQL on a scratch database; the rollback through `psql -f`.
- **Break on purpose, and see a test fail:** `payoutNumberReady` called second; the day's unique index dropped; `Payout_one_unfinished` dropped; the balance read before the shop's lock; `PAYOUT_RETURNED` for the whole amount after a part paid; `maySend` always yes; the origin set to the payout's id; the room without the other kind, then with the held ones; `unpaidXaf` used in place of `paidXaf`; the number compared by its digits only.
- **Web:** each state, both languages. Browser (`cdt`): pay, hand over, release, run the batch, read « Mon argent ».

## Read again as an attacker (01/01/2027)

| Tried | Found | Now |
|---|---|---|
| Two payouts of one shop | A failed one retried while its money left with the next batch | No retry at all; one unfinished per shop in the database |
| Full batch, then yesterday's sends still inside 24 h | The gate would stop every day | The room, and passes until 11:50 |
| The gate stopped for 3 days | One more payout queued each day, all leaving at the restart | Nothing queued while stopped; one unfinished per shop |
| Same digits, another row (number changed, then back) | A change still waiting its 72 h could be paid | `maySend` compares the row **and** the digits |
| Shop suspended, then the batch | Null from `payoutNumberReady` | Criterion 12 |
| Late « paid » on a held payout | The hook refused it and looped | Any unfinished state is accepted |
| Dispute opened after the release | Refused after 24 h (09-04); released at 24 h 05 | Criterion 13; with the trust option: 08-15 |
| A failed payout the owner later says was paid (story « doubtful operations ») | Its money may have left again with the next batch | That story debits the shop: it owes, and its next payouts pay it back. `Payout` keeps `FAILED` |
| A shop owner asks another shop's figure | No parameter in the route | Criterion 18 |

## Cross-review (01/01/2027)

- The room no longer counts held and unknown payouts: two of them stopped every shop for weeks (P11, criterion 9).
- An unknown payout is answered in 08-17, not 08-09.
- The money of a shop with no owner had no way out: 08-18 now records the payment by hand.
- 08-17 and 08-19 are both needed before real money.
- Locks checked in the code: advisory `payout-number`, then `Store`, then inserts. Right, unchanged.

## Acceptance Traceability

1. `apps/api/test/payouts.e2e-spec.ts::criterion 1: P1, one payout of 14 000 F…` and `::criterion 1: P2…`
2. `apps/api/test/payouts.e2e-spec.ts::criterion 2: P5, only 500 and 501 leave…`
3. `apps/api/test/payouts.e2e-spec.ts::criterion 3: P3, a 311 sends 14 000 F in three parts…`
4. `apps/api/test/payouts.e2e-spec.ts::criterion 4: a 403 gives the money back…`, `::criteria 4 and 5: a 310…`, `::criterion 4: P4…`
5. `apps/api/test/payouts.e2e-spec.ts::criteria 4 and 5: a 310 holds the number back until it changes or is cleared…`
6. `apps/api/test/payouts.e2e-spec.ts::criterion 6: P7, a shop owing 3 000 F…`
7. `apps/api/test/payouts.e2e-spec.ts::criterion 7: P6…`
8. `apps/api/test/payouts.e2e-spec.ts::criterion 8: two passes at once…`
9. `apps/api/test/payouts.e2e-spec.ts::criterion 9: …` (five tests: P9, the order, P10, queued, P11)
10. `apps/api/test/payouts.e2e-spec.ts::criterion 10: …` (the three pauses, then the restart)
11. `apps/api/test/payouts.e2e-spec.ts::criterion 11: a %s with three payouts queued…` (305 and 307)
12. `apps/api/test/payouts.e2e-spec.ts::criterion 12: …` (before the batch, the change not due, between the queue and the call)
13. `apps/api/test/payouts.e2e-spec.ts::criterion 13: one order released and one still held…`
14. `apps/api/test/payouts-races.e2e-spec.ts` (every test of the file)
15. `apps/api/test/payouts.e2e-spec.ts::criterion 15: …` (two tests); the payout term of `expectLedger` (`apps/api/test/fixtures/ledger-world.ts`)
16. `apps/api/test/payouts.e2e-spec.ts::criterion 16: …` (a shop that fails, a crash inside the hook); before the send and during it: `::criterion 8`
17. `apps/api/test/migrations/payouts.e2e-spec.ts`
18. `apps/api/test/payouts.e2e-spec.ts::criterion 18: …` (two tests)
19. `apps/web/__tests__/next-payout.test.tsx` (every state, both languages). Widths and no overflow: browser only, outside verify (tasks.md, Result)
20. `apps/api/test/payouts.e2e-spec.ts::criterion 20: no route queues a payout…`

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

- **Stop first:** `PAYOUT_BATCH_ENABLED=false`, restart. Wait until no `SHOP` disbursement is unfinished.
- **Code only:** then revert. Without its hook, 08-14 neither queues nor sends a `SHOP` disbursement: one left unfinished would stay there, and an answer already on its way would fail at its end.
- **Table:** `prisma/rollbacks/20270101100000_payouts.down.sql`, one `DO` block: locks the table, refuses if it has one row, else drops the trigger, the function, the table and the type, and removes its `_prisma_migrations` row. The notification values stay: Postgres cannot drop an enum value.

### Round 1 — FAIL (money, races, tests)

- [x] P2 `apps/api/src/payments/disbursements/disbursements.service.ts:122-129` (`roomXaf`) — asked operations and waiting disbursements are read in two snapshots; a send committed in between is counted in neither, the batch over-queues and the gate stops with `DAILY_LIMIT` — fix: one SQL statement, one snapshot, with the interleaving test (swapping the reads is not enough).
- [x] P2 `apps/api/src/payments/payouts/payout-batch.service.ts:100-102` — a daily limit under about 555 556 F blocks large shops for ever without an alert — fix: amount capped at min(500 000, batch limit), the rest the next day; a batch limit under 500 F is reported.
- [x] P2 `apps/api/src/payments/payouts/payout-rule.ts:66-67`, `apps/web/components/seller/money/next-payout.tsx:20,31` — a suspended shop that owes money reads that the money is kept for it — fix: `OWING` first on a negative balance, API and web tests.
- [x] P2 `apps/api/test/fixtures/payout-world.ts:56` — `payouts.e2e` hits the 120 a minute limit on a fast machine — fix: `THROTTLE_LIMIT` as in `test/identity/terms.e2e-spec.ts`.
- [x] P3 `payout-hook.ts:33` — no test fails when the `disbursementId` and `amountXaf` check in `maySend` is removed — fix: add one.
- [x] P3 runbook about line 112 — « passera la première » is not guaranteed for a shop skipped for lack of room — fix: oldest due first if simple, otherwise correct the text.
- [x] P3 `payout-batch.service.ts:99` — the refused-number guard compares the row id, not the digits — fix: compare the digits.
- [x] P3 shop's view — « en cours d'envoi » while the gate is stopped, « demain » between 10:00 and 11:50, `NUMBER_REFUSED` while the replacement waits — fix: true wording for each, or refuse with the reason.
- [x] P3 `run()` — nothing proves it takes lock 19 — fix: one test.

### Round 2 — FAIL (independent, Opus 5.6, 01/01/2027; no double payment, no wrong number)

- [x] P2 `apps/api/src/payments/payouts/payout-batch.service.ts:115-117` — at the default limits, a shop with a large balance skipped for room can wait for ever, silently, while small shops refill the 24 h window each day — fix (a): when a shop is skipped for room and its money was already due on an earlier day, queue nothing for the shops behind it in that pass (a first-day skip still tries the next shop; refines the spec's line, note it); (b) report `PAYOUT_BATCH_WAITING` with the `storeId` when a shop is still skipped at the last pass, runbook. Test: three small shops at 150 000 F a day, one never-paid shop at 500 000 F, paid within days.
- [x] P3 `test/payouts.e2e-spec.ts` criterion 9 order test passes with the order removed — fix: the lower-id shop is the recently paid one.
- [~] P3 a refund over the 10 % margin stops the gate — carried to 08-07 (room checked before queueing, or the refund waits).
- [x] P3 `next-payout.service.ts` — `CHECKING` and `WAITING` show the whole amount when a part was already paid — fix: the part confirmed, or « versement de … ».
- [x] P3 a replacement number awaiting the admin reads `NUMBER_REFUSED` — fix: a line for the other in-progress states.
- [x] P3 `payout-batch.service.ts` `pass` — the gate is read once per pass — fix: read again per shop.
- [x] P3 `docs/ops/backups.md` step 7 — name the 10:00 batch and `PAYOUT_BATCH_ENABLED=false`.

### Round 3 — FAIL (independent, Opus 5.6, 01/01/2027; no double payment, no wrong number)

- [x] P2 `apps/api/src/payments/payouts/payout-batch.service.ts:95-97,135-141` — an overdue shop that wants its whole amount ends every pass: with a lowered limit (500 000 F) and one 5 000 F refund a day, nobody is paid from day 2 on; same at the default limit with 405 000 F of refunds a day — fix (orchestrator's rule, the owner accepted payment in several parts on 31/12): before 11:00 an overdue shop without full room still ends the pass, so that yesterday's sends leave the window; from the 11:00 pass it takes the room that is left if that is at least the minimum (500 F), and the pass goes on with the next shops. Tests over 7 simulated days with a daily refund: limits 500 000, 100 000 and the default — done with two changes to the rule (Decisions, round 3): `test/payouts.e2e-spec.ts::a limit of %i F and %i F of refunds every day: a large overdue shop is paid in parts, and freezes nobody` (limits 500 000, 100 000, default), `test/payouts.e2e-spec.ts::…four large shops at once: each in turn, never for a few francs`, `test/payouts.e2e-spec.ts::a shop whose payouts all fail after a part goes behind the others, which are paid`, `test/payouts.e2e-spec.ts::a shop never paid counts from its first number…`, `test/payouts.e2e-spec.ts::a part is paid as one payout…`, `payout-rule.spec.ts::a shop’s turn (the queue)`; round 2's `test/payouts.e2e-spec.ts::a large shop is paid within days…` still green.
- [x] P3 `spec.md:29` still says « the next shop is tried » without this rule — spec, batch, candidates and step 5; `PLANNED` in the shop's view: `next-payout.test.tsx::a planned amount is never a promise of the whole…`.
- [x] P3 `PAYOUT_BATCH_WAITING` is lost when the 11:50 pass does not run — fix: also said by the next pass that runs, once a day — `test/payouts.e2e-spec.ts::a shop left waiting while the 11:50 pass did not run is said by the next pass, once a day`.
- [x] P3 `docs/ops/backups.md` step 7 — name the story that records a payout by hand (08-18, `SHOP_PAID_BY_HAND`) — text only, no test.

### Round 4 — PASS (queue simulation, money, tests)

Independent reviewer (fresh Opus, last round), 01/01/2027: no P0, P1 or P2; four P3. Depths: architecture good, tests deep, security good, quality good, e2e deep (API).

- [x] P3 `docs/ops/runbook.md` (`DAILY_LIMIT`, `ABOVE_DAILY_LIMIT`, `PAYOUT_BATCH_WAITING`) advised raising `MONEY_OUT_DAILY_MAX_XAF`, but `money-out.config.ts` refuses above 1 000 000 F and the API would not start — fixed: the variable only goes back up to 1 000 000 F; above it `DAILY_MAX_XAF` changes in code, by the owner's decision.
- [x] P3 `payout-batch.service.ts` `pass` — `PAYOUT_BATCH_WAITING` names only the shop that holds the queue — fixed by one runbook sentence (others may wait behind it, and where to look); no code change.
- [~] P3 the `overdue` input of `payoutTurn` earns little — kept: changing it would change the result of the spec's P9; candidate for later.
- [x] P3 runbook « two empty days in a row, never » too strong (so is « never two in a row » under Decisions, which speaks of the simulations run then) — fixed: rare, seen only with failed or held payouts, or a stopped gate.
