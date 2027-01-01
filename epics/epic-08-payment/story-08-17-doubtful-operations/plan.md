# Plan — Story 08-17

## Implementation Context

API (`apps/api`):
- migration `20270101120000_payout_corrections` (+ `.down.sql`); `schema.prisma`; 08-04's spec: its table « What each entry may write » and « Accounts »;
- new `src/payments/review/{review-rule,review-list.service,review-answers.service,found-paid.service,review.dto,review.errors}.ts` (+ specs);
- `src/payments/disbursements/disbursement-book.ts`: `conclude` becomes public as `concludeIn(tx, id, clock)`, no other change; `lockOrigin(tx, kind, originId)` exported; `disbursements.service.ts`: `checkRetry` takes off `foundPaidXaf` of every row of the origin with `foundPaidAt` after the failed row's `createdAt`; `src/payments/refunds/refund-sweeps.service.ts` (one step, « The refund's row »);
- `src/payments/operation-book.ts`: `followIn`, `closeIn`, and `lock` reused; `payment-settlement.service.ts`: **no change**;
- `src/ledger/{ledger-lines,ledger-reads}.ts`: `LOSSES` in `DEBIT_ACCOUNTS`; `entryOf(db, origin)` (read); `payments/owner-share.ts` takes `LOSSES` off, if it exists;
- new `src/admin/money-review.controller.ts`, `admin.module.ts`, `journal-kinds.ts`; `packages/shared/src/{audit,errors}.ts`; `error-codes.ts`; `roles-coverage.spec.ts`; `payments.module.ts` (exports), `public/index.ts`;
- tests `test/money-review.e2e-spec.ts`, `test/money-review-races.e2e-spec.ts`, `test/migrations/payout-corrections.e2e-spec.ts`; `test/migrations/ledger.e2e-spec.ts` (`PLANNED`, 242 and 35), `test/ledger.e2e-spec.ts` (AC 9: 11 accounts), `ledger-lines.spec.ts`, `ledger-writes.spec.ts`; OpenAPI regenerated.

Web: `app/[locale]/(admin)/admin/money/review/page.tsx`, `components/admin/money/{review-list,review-answer}.tsx`, `lib/money-review.ts`, `lib/{navigation,admin-nav,client-messages}.ts`, `admin/page.tsx` (one sentence), `messages/{fr,en}.json`.

Search anchors: `DisbursementBook.end`, `keepMismatch`, `answerIn`, `nextStatus`, `Disbursements.cancel`, `OperationBook.lock`, `nextPollAt`, `ProviderOperation_one_open`, `ModulesContainer` (the walk of `mark-paid.e2e-spec.ts`).

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a route that reaches `OrderPayments` or `PaymentSettlement` (the walk of `mark-paid.e2e-spec.ts` also goes through the registered disbursement hooks: 08-06's and 08-07's must not hold them either); `OperationBook.fail` for an owner's answer (it rewrites `raw` and sets the intent `FAILED` whatever the other tries); a call to MMGate in a transaction; `resume`, `queue` or `restart` from here; a lock on `Store`.

Size: about 1 500 changed lines without tests, of which 140 are the copied SQL function (4 lines differ).

## Migration

As 08-04's spec says, in this order, `SET lock_timeout = '5s'` first:

1. `ALTER TYPE "LedgerAccount" ADD VALUE IF NOT EXISTS 'LOSSES';` and `'UNMATCHED'`; `ALTER TYPE "LedgerOriginKind" ADD VALUE IF NOT EXISTS 'PAYOUT_DIFFERENCE';` and `'PAYOUT_FOUND_PAID'`.
2. The whole `binah_ledger_check_transaction` of the last migration that wrote it, `CREATE OR REPLACE FUNCTION`, its `SET search_path` kept, with two lines more:

```sql
WHEN 'PAYOUT_DIFFERENCE' THEN CASE WHEN is_debit THEN NEW."account" IN ('LOSSES', 'PROVIDER_CASH') ELSE NEW."account" IN ('PROVIDER_CASH', 'UNMATCHED') END
WHEN 'PAYOUT_FOUND_PAID' THEN CASE WHEN is_debit THEN NEW."account" IN ('SHOP_AVAILABLE', 'REFUNDS_PENDING', 'LOSSES') ELSE NEW."account" = 'PROVIDER_CASH' END
```

The new values are used in a function's text only, which Postgres reads when it runs: legal in the transaction that adds them. Neither new account needs an order or a shop: no new CHECK on the ledger.

3. `ProviderOperation.ownerAnsweredAt` (null: no answer that ends it was given by hand; `FOLLOW` does not write it). `Disbursement.foundPaidXaf` integer and `foundPaidAt`; CHECK: both null, or both set, from 1 to `amountXaf`, with `status` `FAILED`. 08-14's trigger on a final row freezes `status` and `reason`, not these columns. « Once » is held by the row's lock and by the ledger's unique origin.

`ledger-writes.spec.ts`: this migration in the list that `matching(GUARDS_OFF, migrations)` answers. Walk: 11 kinds × 11 accounts × 2 sides = 242; accepted 27 + 4 + 4 = 35. If 08-20 merged `REFUND_CLOSED` before: 12 × 11 × 2 = 264, accepted 37. Any other kind merged before: copy its function, and count again.

What the database does not check, added to 08-04's table: that a difference or a found payment matches an operation that exists, and its amount. Held by this story's two services.

## Design

### An answer about a payout or a refund

1. No transaction: read the operation; when it has an IDOPER, `provider.status(idoper)`.
2. One `READ COMMITTED` transaction:

| Step | Lock or write |
|---|---|
| a | the gate's row, `FOR UPDATE` (as `answerIn`: a late answer of MMGate waits here) |
| b | every disbursement of the origin, `ORDER BY "createdAt", "id" FOR UPDATE` |
| c | the operation, `FOR UPDATE`; then compare `seenState`, `seenMismatch`, the age, « still under way », « the open one first » (`OTHER_FIRST`) |
| d | the operation's new state (`idoper` if given, `settledAt`, `nextPollAt`) and `ownerAnsweredAt`; never `raw`. **Another operation of the origin is still in doubt: then h for this one's own difference, i, and the end.** No e, f nor g: the mismatch stays, the rows stay `UNKNOWN` |
| e | every `IN_PROGRESS` row of the origin (the row alone without a mismatch) → `UNKNOWN`, `alertedAt` null, `nextStepAt` now; `mismatch` null on all |
| f | `concludeIn` for each `UNKNOWN` row, oldest first: the hook is called here |
| g | (the lock of h first, when a loss is booked) the money arrived and the operation could not say it (already `CANCELLED`): `cancel` of its disbursement if it is `HELD`; then `cancel` of each later row now `HELD`; then `PAYOUT_FOUND_PAID` and `foundPaidXaf` on the disbursement |
| h | the advisory lock `owner-money` (08-16's: a loss lowers « à vous »), then `PAYOUT_DIFFERENCE` when the amount differs or it went elsewhere |
| i | the journal line |

`concludeIn` returns without doing anything while `nextStepAt` is in the future (a hook that threw): hence the write in e. In the same way, a row it leaves unchanged when it should have moved makes the answer throw (not the partial answer of step d, which does not call it).

In g, « the money arrived » is read for **every** final operation of the origin whose answer was « arrived », not for the last one answered only. At most one operation of an origin is open at a time (08-14: a retry needs a `FAILED` row), so « the open one first » is always possible.

`FOLLOW`: d writes `ACCEPTED`, the IDOPER, `nextPollAt` now; e; f. 08-14's job does the rest. After it, « paid » is written by a status read, so `raw.kind` is `succeeded`; a single payout ends; of a piece, the row was `UNKNOWN`, so the rest is `HELD`.

Why one transaction, when 08-14 keeps the answer and its end apart: there, MMGate's answer exists once and must not be lost. Here the owner can answer again.

### An answer about a payment

`OperationBook.lock` (intent → operation), compare, then:
- `FOLLOW`: `ACCEPTED`, the IDOPER, `nextPollAt` now, `dialCode` null. Two unique indexes can refuse: the IDOPER's (`IDOPER_TAKEN`) and `ProviderOperation_one_open` (`OTHER_PAYMENT_UNDER_WAY`); told apart by the index's name.
- `NOT_SENT`: `CANCELLED`, `settledAt`; the intent `FAILED` only when no other operation of it is open, unknown, under review or succeeded.

`PaymentPoller` and `PaymentSettlement` do what they do for any payment.

### Found paid

Gate → rows of the origin (all final) → the shop or the order, read from the entry `PAYOUT_QUEUED` under this disbursement, or `REFUND_OWED` under its `originId` (`entryOf`): neither 08-06's nor 08-07's table is read. None: `NOT_BOOKED`, refused. Then the entry, its lines: the shop's whole amount; or min(what **this refund** still owes, amount), and the rest in `LOSSES`.

What this refund still owes is read in the ledger, the order's row locked `FOR UPDATE` first, as 08-07's hook does: its `REFUND_OWED`, less the `REFUNDS_PENDING` lines of `REFUND_SETTLED` and `PAYOUT_FOUND_PAID` under every disbursement with this `originId`, less its `REFUND_CLOSED` (08-20). Not `balanceOf(REFUNDS_PENDING, { orderId })`: an order may have two refunds (a late payment and a dispute, or 08-20's second one), and the database would let one take the other's money (D15). Then `foundPaidXaf`. The unique origin and the empty columns make it once.

### The refund's row

One step more in 08-07's `REFUNDS` job, **written here** (08-20 writes nothing for it). Work list: the `Refund` rows `FAILED` with at least one disbursement of theirs (`originId` = the refund, **not** `disbursementId`: in D9 the entry is under A and the refund points to B) whose `foundPaidAt` is set. One transaction each, order → refund:

- `paidXaf` = the sum of the `REFUNDS_PENDING` debits of `REFUND_SETTLED` and `PAYOUT_FOUND_PAID` under all these disbursements. Computed again, never added to: a second run changes nothing. **Not `foundPaidXaf`**: in D10 it says 4 520, of which 2 520 only were owed.
- Nothing left: `PAID`, `reason` null, `settledAt` now. Something left: still `FAILED`, and 08-20's « Renvoyer » sends the rest.
- No message to the reader: the money reached them earlier. The page says it.

State added to 08-07's table: `FAILED` → `PAID`, by this step, ledger: nothing (the entry exists). Until it has run, `foundPaidXaf` stops the door and 08-20's `REFUND_BOOKS_DIFFER` stops the desk.

### At the same time

| At the same time | Who waits | Result |
|---|---|---|
| Two answers, two tabs | the gate | The second reads another state: `OPERATION_MOVED` |
| MMGate's late answer to `disburse` | the gate | First: the owner's page is out of date. Second: the operation is final; 08-14 reports `PAYMENT_ANSWER_LOST` with the IDOPER, and keeps a mismatch. 10 minutes of age make it all but impossible |
| A status read (`writeStatus`) | the disbursement | As above; a final operation does not move |
| The job's `end` on the same row | the disbursement | One of the two ends it; the hook is called once per change |
| `takeNext` | the gate | Nothing of the origin is `QUEUED` after an answer |
| « Renvoyer » a failed refund (08-20) and « found paid » | the disbursement | Found first: the retry is refused, or smaller. Retry first: its row is open, found paid is refused; the retry is cancelled, then found paid is given |
| « Relancer » / « Annuler » (08-19, 08-20) | the disbursement | After the answer: it works on what is `HELD`. Before: refused, the row is not `HELD` |
| The 10:00 batch (08-06), same shop | nobody | « Found paid » after the batch took the money: the shop owes it (D8). No lock on `Store`: 08-06 takes the shop first and the disbursement next, this story the reverse; they would deadlock |
| A payment settled by the job | the intent | One of the two; never both |
| The reader pays again | the intent | `OTHER_PAYMENT_UNDER_WAY`, or the old operation is closed first |

Order of locks: gate → disbursements (oldest first) → operation → the hook's rows (order first) → `owner-money` → ledger. `owner-money` is 08-16's; if 08-16 is not merged, its small function is created here. Payments: intent → operation. As 08-14.

## Decisions

« Assumption (owner absent, 01/01/2027) » unless said.

- **A reader's payment is not declared « réussie » by hand.** The first spec let the owner do so. Rule A4 and the test « no controller reaches OrderPayments » forbid it, and it is not needed: with its number, MMGate says it itself. Past 15 minutes the order has ended anyway: the money goes to `SUSPENSE`.
- For a payout, a hand may say « arrived » only when MMGate was already asked (under review, or a mismatch). For an `UNKNOWN` one, its number is given and MMGate answers.
- The amount and the last two digits are typed, not shown to be confirmed: the wrong line of the dashboard is the likeliest mistake.
- Less than asked: the missing part goes to `UNMATCHED`, not back to the shop's balance: it would leave at 10:00 by itself after an answer that may be wrong.
- To another number: the payout is not « paid ». The shop is still owed, the loss is ours.
- Two accounts rather than one « écarts »: what we owe and what we lost must not hide each other.
- `LOSSES` lowers « à vous » at once: what is lost is not withdrawn.
- Orange codes never dialed cannot be closed by hand while MMGate says « waiting »: the code may still be dialed (question 14). They can only be asked about again.
- The second factor is the desk's, 12 h.
- No new table: the journal holds the answer, the states hold the « once ». Two columns on `Disbursement`, so that the door itself refuses to pay again what was found; one on `ProviderOperation`, because `raw` is never rewritten and would keep an answered operation in doubt for ever.

## Screens

390 px and 1440 px, `/fr` and `/en`. Namespace `moneyReview`. Page `/admin/money/review`.

| Place | fr | en |
|---|---|---|
| « À traiter » | {count} opération(s) d’argent à vérifier | {count} money operation(s) to check |
| Eyebrow / title / lead | Guichet · Argent / À vérifier / Ouvrez le tableau de bord MMGate, cherchez l’opération, puis dites ce que vous y lisez. | Desk · Money / To check / Open MMGate’s dashboard, find the operation, then say what you read there. |
| Nothing | Rien à vérifier. | Nothing to check. |
| Groups | Envois en doute / Paiements en doute / Codes Orange jamais composés / Bloquées depuis plus d’un jour / Envois refusés ou annulés | Sendings in doubt / Payments in doubt / Orange codes never dialed / Stuck for more than a day / Sendings refused or cancelled |
| Row | {amount} vers {operator} •• {digits} · {date} à {time} / Pour {shop} · Remboursement de {ref} · Commande {ref} / N° MMGate {idoper} · Pas de numéro MMGate | {amount} to {operator} •• {digits} · {date} at {time} / For {shop} · Refund of {ref} · Order {ref} / MMGate no. {idoper} · No MMGate number |
| Why | MMGate n’a pas répondu. / MMGate n’a rien dit de définitif en 24 h. / MMGate a répondu un autre montant. / …un autre numéro. / …un autre montant et un autre numéro. | MMGate did not answer. / MMGate said nothing final in 24 h. / MMGate answered another amount. / …another number. / …another amount and another number. |
| Stuck | Déjà au grand livre : ne répondez rien, prévenez le développeur. / Le suivi automatique est arrêté ? Voir le guide. | Already in the ledger: answer nothing, tell the developer. / Has the automatic follow-up stopped? See the guide. |
| Answers | Je la trouve : demander à MMGate / Elle n’y est pas, ou elle est annulée / L’argent est arrivé / L’argent est parti vers un autre numéro / MMGate l’a payé quand même | I found it: ask MMGate / It is not there, or it is cancelled / The money arrived / The money went to another number / MMGate paid it all the same |
| Fields | N° d’opération MMGate / Montant lu chez MMGate / Deux derniers chiffres du numéro / Pourquoi | MMGate operation no. / Amount read at MMGate / Last two digits of the number / Why |
| Confirm, nothing left | Rien n’est parti ? L’envoi attendra que vous le relanciez ou l’annuliez. | Nothing left? The sending will wait until you send it again or cancel it. |
| Confirm, arrived | {amount} sont arrivés ? L’envoi sera compté comme payé. | {amount} arrived? The sending will count as paid. |
| + more / + less | {amount} de trop : comptés en perte. / Il manque {amount} : ils restent à donner, rien ne part tout seul. | {amount} too much: counted as a loss. / {amount} missing: still to be given, nothing leaves on its own. |
| Confirm, elsewhere | {amount} partis ailleurs : comptés en perte. {shop} n’a rien reçu. | {amount} gone elsewhere: counted as a loss. {shop} received nothing. |
| Confirm, found paid, shop | {amount} seront repris sur l’argent disponible de {shop}. | {amount} will be taken back from what {shop} has available. |
| Confirm, found paid, refund | Le remboursement de {ref} sera compté comme payé. | The refund of {ref} will count as paid. |
| A retry waited | Un deuxième envoi attendait : il est annulé. | A second sending was waiting: it is cancelled. |
| Done | Réponse enregistrée. / MMGate va être interrogé dans la minute. | Answer saved. / MMGate will be asked within a minute. |
| `OPERATION_MOVED` | L’opération vient de changer. Regardez-la de nouveau. | The operation has just changed. Look at it again. |
| `TOO_EARLY` | Trop tôt : MMGate peut encore répondre. Revenez à {time}. | Too early: MMGate may still answer. Come back at {time}. |
| `MMGATE_SILENT` | MMGate ne répond pas. Rien n’a été enregistré ; réessayez plus tard. | MMGate does not answer. Nothing was saved; try again later. |
| `MMGATE_SAYS_OTHERWISE` | MMGate dit : payée. / refusée. / en attente. Rien n’a été enregistré. | MMGate says: paid. / refused. / waiting. Nothing was saved. |
| `AMOUNT_DIFFERS` / `NUMBER_DIFFERS` | Ce n’est pas le montant demandé : ce n’est peut-être pas la bonne ligne. / Ce n’est pas le bon numéro : ce n’est peut-être pas la bonne ligne. | This is not the amount asked: maybe not the right line. / This is not the right number: maybe not the right line. |
| `IDOPER_TAKEN` / `OTHER_PAYMENT_UNDER_WAY` / `STILL_UNDER_WAY` | Ce numéro est celui d’une autre opération. / Un autre paiement de cette commande est en cours. / Un envoi du même versement est encore suivi. | That number belongs to another operation. / Another payment of this order is under way. / A sending of the same payout is still being followed. |
| `OTHER_FIRST` / `ALREADY_PAID` | Un autre envoi du même argent est aussi en doute : répondez d’abord pour lui. / Cet envoi est déjà compté comme payé. Dites ce qui est arrivé. | Another sending of the same money is in doubt too: answer for that one first. / This sending already counts as paid. Say what arrived. |
| First of two answers | Réponse enregistrée. Il reste un envoi à vérifier pour ce même argent. | Answer saved. One more sending of the same money is still to be checked. |
| Hook failed, no hook | Rien n’a été enregistré. Réessayez ; si cela recommence, prévenez le développeur. | Nothing was saved. Try again; if it happens again, tell the developer. |
| Journal `OPERATION_RESOLVED_BY_OWNER`, `PAYOUT_FOUND_PAID` | Opération vérifiée à la main / Envoi retrouvé payé | Operation checked by hand / Sending found paid |

The journal's `after`: the operation, the answer, the amount asked and read, MMGate's number as `IDOPER-…`, the disbursements cancelled. No phone digit.

## Security Questions (for the STRICT review)

- Is there an order of answer, late answer, retry and « Relancer » that pays twice without two hands?
- Can « paid » be said for something not paid, or the reverse, without the owner having typed it against what MMGate says?
- Can an answer make money leave by itself?
- Can a payment be confirmed without MMGate (rule A4)?
- Can a digit beyond the last two reach a page, a log or the journal?

## Test Plan

- Unit: the rule (which answers for which state, kind, mismatch, age, MMGate's word).
- e2e: 1 to 13, 15, 16, 18, 19, 21, with a recording hook that writes 08-06's and 08-07's lines (written from 08-04's table), MMGate by a spied provider. Every payout test ends with 48 h of `tick`, the gate open, and the number of `disburse` calls.
- Races: 14, and 6 with a second connection reading the retry during the answer; each against a transaction held open.
- Migration: 17, the rollback, a second apply.
- Break on purpose, and see a test fail: the list read by the disbursement's status; step e removed (1, with `raw.kind` `auth`); e for its own row only (a retry left `IN_PROGRESS`); `raw` rewritten (2, the piece); the mismatch cleared while `PENDING`; the retry's cancel after the commit; `seenState` ignored; the intent set `FAILED` always; `foundPaidXaf` left out of `checkRetry`, then read on the failed row alone (D9); the loss computed from the order's `REFUNDS_PENDING` (D15); the mismatch cleared by the first of two answers (D14); the refund's step reading `disbursementId` only, or `foundPaidXaf` (D9, D10); the 10 minutes; each new SQL line.
- Web: each answer's two steps, each refusal. Browser: 390/1440, fr/en.

## Cross-review (01/01/2027)

- Found paid takes at most what **this** refund still owes, not the order's `REFUNDS_PENDING` (D15): else it used another refund's money, which then stayed blocked for ever.
- Two sendings of one origin in doubt: the open one is answered first, the mismatch goes with the last answer (D14, criterion 21, `ownerAnsweredAt`): else one answer hid the other and money was gone without an entry, or the second could never be booked.
- The step that brings the `Refund` row up to date is written here, reads every disbursement of the refund, and the ledger's line rather than `foundPaidXaf` (known gap). So 08-07 must land first.
- A late mismatch on a `SUCCEEDED` operation has its rule.
- `owner-money` is created here if 08-16 is not merged.
- Migration `20270101120000`, after 08-07's.

## Acceptance Traceability

1. to 21. (filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the code: operations wait again, the ledger stays right, the function still accepts what it wrote. The `.down.sql` refuses while one entry of the two kinds exists; else it puts back the function before and drops the three columns. The four enum values stay (Postgres cannot drop one): unused, and the migration applies again (`IF NOT EXISTS`).
