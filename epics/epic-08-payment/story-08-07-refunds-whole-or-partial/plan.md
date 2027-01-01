# Plan — Story 08-07

## Implementation Context

Files, API (`apps/api`):
- new `src/payments/refunds/{refund-rule,refunds.service,refund-sweeps.service,refund-hook,refund-notices,order-refunds.controller,seller-order-refunds.controller,refunds.dto}.ts` (+ spec for the rule);
- `src/disputes/dispute-outcome.ts`: `outcomesOf(db, orderIds)`, the same read for several orders; `public/index.ts`;
- `src/payments/{payer-number,payment-state,payments.module,payments-writes.spec}.ts`, `public/index.ts`; 08-13's escrow read, for `REFUNDED`;
- `src/notifications/notifications.service.ts` (`REFUND_SENT`), `src/common/phone-messages/{whatsapp-message-sender,meta-constants}.ts` + spec;
- `src/common/cron-lock.ts` (`REFUNDS: 20`), `common/config/env.ts`, `.env.example`, `vitest.config.e2e.ts`;
- `src/admin/journal-kinds.ts`, `packages/shared/src/audit.ts`;
- `prisma/schema.prisma`, two migrations, two rollbacks;
- `docs/legal/registre-des-traitements.md` (the paying number's retention), `docs/ops/{runbook,alerts}.md`, `docs/deployment.md`;
- `test/refunds.e2e-spec.ts`, `test/refunds-races.e2e-spec.ts`, `test/migrations/refunds.e2e-spec.ts`, `test/fixtures/ledger-world.ts`; OpenAPI regenerated.

Web (`apps/web`): new `components/orders/refund-line.tsx`; the order's page and its payment state, the seller's parcel, `components/orders/escrow-line.tsx`, the dispute's thread and the owner's decision panel; `messages/{fr,en}.json`.

Search anchors: `escrowParts`, `refundedFees`, `outcomeOf`, `refundBookedAt`, `closedWhere`, `REFUND_DUE`, `decidedRefundLater`, `refundLater`, `adminDisputes.decision.noMoney`, `ORDER_ACCEPTED` (every place a notification kind is declared).

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: an amount or a number from a request; a second proration; a write in `Dispute` or `Order`; a lock in `maySend`; `retryOf` (08-20); a provider call; `disputes` or `orders` importing `payments`.

## Model

```prisma
enum RefundCause  { SHOP_CANCELLED NOT_HANDED_OVER_7D DISPUTE_AGREED DISPUTE_DECIDED LATE_PAYMENT DOUBLE_PAYMENT SHOP_SUSPENDED_PAID OWNER }
enum RefundStatus { WAITING_OWNER QUEUED HELD PAID FAILED CLOSED }   // CLOSED: 08-20 only

/// One sum owed to one reader (story 08-07). Written by `payments` only. Never a number in it.
model Refund {
  id             String       @id @db.Uuid
  orderId        String       @db.Uuid   // Restrict
  storeId        String       @db.Uuid   // Restrict
  cause          RefundCause
  originId       String       @unique @db.Uuid   // the dispute, the operation, or the order (08-20)
  operationId    String       @db.Uuid   // Restrict: the collection given back; its number, its operator
  whole          Boolean
  booksXaf       Int          // refunded books, without fee nor delivery
  amountXaf      Int
  paidXaf        Int          @default(0)
  status         RefundStatus
  reason         String?
  disbursementId String?      @unique @db.Uuid   // Restrict: the current one
  alertedAt      DateTime?
  createdAt      DateTime     @default(now())
  settledAt      DateTime?
  items          RefundItem[]
  @@index([orderId])
  @@index([status, createdAt])
}
model RefundItem { refundId, orderItemId, quantity Int, amountXaf Int, @@id([refundId, orderItemId]) }   // Restrict
```

Migrations, after the last merged one:
1. `20270101110000_refunds`: both tables, `lock_timeout` 5 s. CHECKs: amount 1 to 2 147 483 647; `0 ≤ paidXaf ≤ amountXaf`; `PAID` ⇔ `paidXaf = amountXaf`; `settledAt` exactly when `PAID` or `CLOSED`; `reason` exactly when `WAITING_OWNER`, `HELD`, `FAILED` or `CLOSED`; a disbursement when `QUEUED`, `HELD`, `PAID` or `FAILED`, none when `WAITING_OWNER`; `0 ≤ booksXaf ≤ amountXaf`. Trigger `Refund_frozen` (`BEFORE UPDATE`): order, shop, cause, origin, operation, whole, books, amount and `createdAt` never move; `paidXaf` never goes down; `PAID` and `CLOSED` are final (but `alertedAt`). Trigger on `RefundItem` insert: quantity at most the line's; no update, no delete.
2. `20270101110100_refund_notifications`: `NotificationKind` gains `REFUND_SENT`.

Before the first refund of an order no column of 08-04's tables changes: `OrderEscrow` already has all it needs.

### States

| From | To | When | Ledger |
|---|---|---|---|
| — | `QUEUED` / `WAITING_OWNER` | the job | `REFUND_OWED`, both |
| `WAITING_OWNER` (Orange) | `QUEUED` | the job, `REFUND_TO_ORANGE=on` | — |
| `QUEUED`, `HELD` | `HELD` | hook `held` | — |
| `QUEUED`, `HELD` | `PAID` | hook `paid` | `REFUND_SETTLED` |
| `QUEUED`, `HELD` | `FAILED` | hook `failed` | `REFUND_SETTLED` for the part paid |
| `FAILED`, `WAITING_OWNER`, `HELD` | `QUEUED`; `CLOSED` | 08-20 | `CLOSED`: 08-20's own entry |
| `FAILED` | `PAID` | 08-17's step of this job, a sending found paid | nothing more: `PAYOUT_FOUND_PAID` exists |

## The job

Two reads, no lock, in pages of 200 by id:
- **held**: `OrderEscrow` open with `refundBookedAt` null, then `outcomesOf(db, orderIds)`. It starts from our own work list, so no date limit can forget a dispute;
- **set aside**: `ProviderOperation` `COLLECT`, `SUCCEEDED`, `orderOutcome` not null and not `PAID`, without a `Refund` whose origin is the operation.

Then one transaction per case (spec, 1 to 9). For money set aside, step 3 reads `balanceOf(SUSPENSE, { orderId })` instead: it must cover the operation's amount.

**Lock order of a first refund:** order → shop → `OrderEscrow` → refund row → `queue()` → ledger. As 08-04's plan. The job writes the `Refund` before `queue()` only if the foreign key asks for it: `disbursementId` is set in the same transaction either way.

**Why shared.** Every write of a shop (« Accepter », « Colis prêt », the code, a stock correction) starts with `ownApprovedShop`, which takes the shop's row `FOR SHARE`, **then** the order or the copies. A refund goes the other way: order, then shop. Two shared locks do not wait for each other, so nothing crosses. `FOR NO KEY UPDATE` here would deadlock with a shop accepting the same order. Shared is enough: this story never reads `SHOP_AVAILABLE`, and a suspension still waits. **For 08-15**, which must read that balance under a strong lock: take 08-06's advisory lock or the shop's row *before* the order, or run once more when crossed; 08-04's note « lock the shop's row as 08-06 does, after the order's » and the old 08-07 spec's `FOR NO KEY UPDATE` are not safe: read in the code on 01/01, `seller-orders.service.ts` and `seller-parcel.service.ts` hold the shop shared and then wait for the order. The one order for a refund: the order first, then its shop, shared, never stronger.

**The hook:** the disbursement (held by 08-14) → the order, `FOR UPDATE` → the refund → ledger → outbox row → journal. 08-04 already takes the order's row at commit: taking it first changes nothing in the order.

### At the same time

| Meets | What it locks | Result |
|---|---|---|
| Release (08-13) | order, then `OrderEscrow` | Refund first: the release then sees `refundBookedAt` and pays the rest. Release first: 08-13 had seen the refund owed and did nothing |
| A second `REFUNDS` job | order | It waits, then finds `refundBookedAt` or the origin |
| The dispute being settled | order, dispute | Not committed: not seen; a minute later |
| `markPaid`, 08-04's booking | order, ledger | The suspense entry is there or not; not there: a minute later |
| Payout batch (08-06) | advisory lock, `Store` | One waits on the shop's row. Different accounts |
| The shop's « Accepter », « Colis prêt », code | `Store` `FOR SHARE`, then the order | Shared on both sides: only the order's row makes one wait |
| Suspension | `Store` `FOR UPDATE` | One waits. The reader is refunded either way |
| Checkout, settlement at the same shop | copies or order, then `Store` `FOR SHARE` | One waits; this transaction takes no copy |
| Handover at the code | order | One waits. Handed over after a whole refund: see « Edge Cases » |
| Account deletion | `User`, intents; then `closedWhere` | The number is kept while owed; masked already: `NUMBER_UNKNOWN` |
| 08-14's T1 and T3 | gate, disbursement, then the hook | The first refund only **inserts** a disbursement: no cycle |

### What a crash leaves

| Crash | Left | Next |
|---|---|---|
| Before the commit | nothing | the next minute |
| After the commit, before the send | refund, disbursement, entry, escrow marked | 08-14's job sends |
| During the send | 08-14's table | never sent twice |
| In the hook, before T3's commit | the operation keeps its answer | the hook is called again |
| After T3's commit | all of it | the message leaves with the sweep |
| Between the refund and the release of the rest | the escrow open, `refundBookedAt` set | 08-13's next minute |

## Payer's number

`closedWhere` today keeps for ever the number of money not owed to an order, and reads `settledOrderWhere` for a paid one. It becomes: no open operation; **no** refund of the order other than `PAID` / `CLOSED`; no success other than `PAID` without a refund; and, for the 30 days, the later of the handover and the last `settledAt`. An order closed `REFUNDED` and never handed over counts from `settledAt`. A disputed order with a refund outcome not booked yet keeps its number.

## Messages and alerts

- `REFUND_SENT` to the reader, by the outbox, under « Suivi de commande sur WhatsApp ». Account deleted: none. Parameters read at send time: amount, order ref.
- No message when the refund starts: the dispute's own message says it (09-04, 09-05), and the page shows it.
- Sentry `REFUND_WAITING`: refund id, status, reason. `alertedAt` is written under the row's lock, only if older than 24 h.

## Decisions

« Assumption (owner absent, 01/01/2027) » unless said.

- **Split**: here, refunds that start by themselves; 08-20, those a person starts, with the stock and the owner's page. Together about 2 700 lines without tests. Here about 1 350. This one alone already pays every dispute and every late payment.
- **Debt goes to 08-15** (parallel.md): `PENDING_DEBT`, 30 days, `OWNER_DECIDES`, the case « already released ». Here an order already closed is never refunded.
- **The origin alone is unique**, not (origin, cause): with the pair, one dispute could be refunded twice under two causes.
- **A job, not a call from `disputes`.** `disputes` must not know `payments` (its own comment says so). Cost: up to a minute.
- **409 on a second request goes to 08-20**: nothing here can be requested. The same promise is criterion 6.
- **The refund is booked even when it cannot leave.** Otherwise an Orange reader would also freeze the shop's money.
- **Orange waits for the owner** until MMGate answers question 15 (08-02's note). A switch, so the answer needs no code.
- **`REFUND_OWNER_DECIDED`** goes to 08-20, with the owner's page.
- **The reader never reads « échoué »**: they can do nothing about it, and the money is still theirs. The owner is alerted.
- **The list of orders keeps « En attente de paiement »** while the money is checked (08-01's P3): it reads no payment, and this story adds none to it. Once refunded the order is ended, and the list says so.
- **Delivery** is given back with the whole order only (existing requirement, R5 shows it).
- From 08-14: `normalise('disburse')` is done there; the sender is no more 08-06's.

### While building (01/01/2027)

- The disbursement is queued before the `Refund` row is inserted, so a `QUEUED` row never lacks it (the `Refund_disbursement` check). One transaction either way.
- Money set aside: the amount is the `SUSPENSE` line of that operation's `COLLECTION` entry; the order's `SUSPENSE` must still cover it. An operation from before the ledger has no entry and is skipped.
- `whole` means nothing is left held; a set-aside refund is `whole`, `booksXaf` 0, no items.
- Several waiting reasons apply: the first of `NUMBER_UNKNOWN`, `ABOVE_MAX`, `ORANGE_NUMBER` is kept. A number is Orange by its prefix or by the operator of the intent.
- The shop's route answers only refunds of held money (a dispute's), never a payment given back from `SUSPENSE`: the shop never had it.
- `GET /v1/seller/orders/{ref}/refunds` answers 403 to an account that is not a seller (the role guard), as 08-13's route; criterion 15's 404 is the other shop's.
- One route more than the spec: `GET /v1/admin/orders/{ref}/refunds` (`@Roles('ADMIN')`), for the owner's dispute page.
- A `HELD` refund cannot leave by resuming its disbursement alone: `maySend` takes `QUEUED` only (spec). 08-20's « Relancer » must move the refund `HELD` → `QUEUED` in the transaction that calls `resume` (`resume` first, before any other lock), or the sending is refused again (`ORIGIN_REFUSED`). Nothing leaves twice.
- `REFUND_HELD` is not journaled: 08-14 reports a held disbursement.
- `ErrorReporter` takes `refundId` and `orderId` for `REFUND_WAITING` and `REFUND_FAILED_TO_START`.
- The shop's row is locked through `lockOrderShop` (`orders/public`), the same `FOR SHARE` as the payment's.
- The old journal of the dispute pages (« dû au lecteur ») is replaced by the refund's state; « Décision » says the refund leaves by itself.
- The pay page sends a refunded reader to the order's page.
- The migration test uses its own scratch database, `<test db>_refunds_migration_test`, as every migration test of the repo.
- **The day's limit** (carried from 08-06's review): a refund queued above what is left of the 24 h limit made 08-14's job stop all the money going out. A refund is now queued only if it fits `Disbursements.roomLeft` (the limit, less what was asked in 24 h and what is queued or under way and not asked yet); else it is booked `WAITING_OWNER` with the reason `DAILY_LIMIT`, tried again every minute before the new ones, and told to the owner as the others. 08-14's gate rule is unchanged. Left open: a payout queued after a refund is not held back by this (08-06's batch must count the same room); an owner's « Relancer » of an older held row can still fill the day; two writers at once would see the same room (today one job only, under its cron lock; 08-20's refunds by hand must keep that in mind).
- **Oldest first under the day's limit** (review round 1): while a `DAILY_LIMIT` refund that could fit an empty day waits, no newer one takes room, neither a waiting one nor a new one (both are booked `DAILY_LIMIT`), even when it would fit what is left. One above the whole limit holds nobody. Cost: small refunds wait with the big one; 08-20's refunds by hand must go through the same room.
- **A refund whose sending throws** (review round 2): `Refunds` remembers, in memory, each waiting refund whose last try threw; `room()` does not count it as older, so the newer ones take what fits the day. It is still tried first at every run: it leaves as soon as its sending works and the day has room, and it counts as older again as soon as a try of it ends without throwing (for instance `DAILY_LIMIT`: the newer ones then wait until it fits). Every take still goes through `roomLeft`, so the day's limit is never passed. Its alerts stay (`REFUND_FAILED_TO_START` at each failed try, `REFUND_WAITING` once a day). In memory because it is only true until the next try: after a restart the first run tries it before any other, and remembers again. A passing failure (a lost connection) lets newer ones pass it for one run only.
- **A ready order refunded whole** (review round 2): the shop's parcel offers no handover and the reader's page shows no code; money set aside given back (late, twice, suspended shop) does not count. Screens only: the API still takes the code until 08-20 cancels the order.

### Assumptions

- Assumption (unconfirmed): a paid order never handed over is told to the owner from day 7 and may be refunded 48 h later, at once when the shop is suspended. Nothing of it is built here: it is 08-20's (`NOT_HANDED_OVER_7D`).
- Assumption (unconfirmed): a refund to an Orange number waits for the owner (`WAITING_OWNER`); the owner's tap is 08-20's. `REFUND_TO_ORANGE=on` sends them without a tap.

## Two stories at once (08-06)

The table of 08-06's plan.md is the one to follow: it lists every shared file. Here: cron key 20, hook of kind `REFUND`, its term of `expectLedger` (cash = successes − payouts confirmed − refunds sent; `REFUNDS_PENDING` = Σ (amount − paid) of the refunds). The second to merge keeps both sides, sets its timestamps again after the other's, and generates OpenAPI again. Neither calls the other.

### Merged with 08-06 (01/01/2027)

- One reading of the day's room: `Disbursements.roomXaf` (payouts at 90 % of the limit, refunds at the whole of it); `roomLeft`, the same SQL, is gone.
- WhatsApp templates: eleven, then `payout_sent` and `payout_number_refused` (08-06) and `refund_sent`: fourteen, set all or none.
- `expectLedger`: cash = successes − payouts confirmed − refunds sent.
- A waiting refund is not counted by the batch. It is tried every minute and the batch every ten, so room that frees at once goes to it first. Open, read in the code and not tested: when the payouts due are above the limit every day and room frees in small parts, each pass can take a part before enough has gathered for a refund above the 10 %; it then waits, alerted every day, until the owner raises the limit. Neither plan says to keep room for it: nothing added.
- A shop that owes after a release has no path here (08-15); the deduction from the next payout is the balance's own (`payouts.e2e` criterion 6). A refund before the release makes the release, then the payout, smaller.
- Proved together: `refunds.e2e` « with the 10:00 payouts ».

## Screens

| Where, state | fr | en |
|---|---|---|
| Order, whole, in progress | Remboursement de {amount} en cours. | Refund of {amount} in progress. |
| Order, partial, in progress | Remboursement de {amount} en cours, pour {titles}. | Refund of {amount} in progress, for {titles}. |
| Order, refunded | {amount} remboursés le {date}, sur le numéro qui a payé. | {amount} refunded on {date}, to the number that paid. |
| Order, late payment, in progress | Paiement reçu après expiration. Remboursement de {amount} en cours. | Payment received after it expired. Refund of {amount} in progress. |
| Order, late payment, refunded | Paiement reçu après expiration, remboursé le {date} : {amount}. | Payment received after it expired, refunded on {date}: {amount}. |
| Order, paid twice, in progress | Cette commande était déjà payée. Remboursement de {amount} en cours. | This order was already paid. Refund of {amount} in progress. |
| Order, paid twice, refunded | Cette commande était déjà payée : {amount} remboursés le {date}. | This order was already paid: {amount} refunded on {date}. |
| Order, suspended shop, in progress | La boutique n’est plus ouverte. Remboursement de {amount} en cours. | The shop is no longer open. Refund of {amount} in progress. |
| Order, suspended shop, refunded | La boutique n’est plus ouverte : {amount} remboursés le {date}. | The shop is no longer open: {amount} refunded on {date}. |
| Escrow line, `REFUNDED` | Votre argent vous est rendu. | Your money is being given back to you. |
| Parcel, partial | {titles} : remboursé au lecteur. Vous recevez {amount} pour le reste. | {titles}: refunded to the reader. You receive {amount} for the rest. |
| Parcel, whole | Commande remboursée au lecteur : ne remettez pas ce colis. | Order refunded to the reader: do not hand this parcel over. |
| Parcel, whole, already handed over | Commande remboursée au lecteur. Vous ne recevez rien pour elle. | Order refunded to the reader. You receive nothing for it. |
| Dispute, in progress (reader, shop, owner) | Remboursement de {amount} en cours. | Refund of {amount} in progress. |
| Dispute, refunded | {amount} remboursés au lecteur le {date}. | {amount} refunded to the reader on {date}. |
| Dispute, not booked yet | Le remboursement part dans les minutes qui viennent. | The refund leaves in the next few minutes. |
| Owner's decision panel, before deciding | Le remboursement part tout seul après votre décision. | The refund leaves by itself after your decision. |
| WhatsApp `refund_sent` | Remboursement envoyé : {1} pour la commande {2}, sur le numéro qui a payé. | Refund sent: {1} for order {2}, to the number that paid. |
| Journal `REFUND_CREATED` | Remboursement dû au lecteur | Refund owed to the reader |
| `REFUND_SENT` | Remboursement envoyé | Refund sent |
| `REFUND_FAILED` | Remboursement refusé par l’opérateur | Refund refused by the operator |

`{titles}`: the books' titles as the order kept them, joined by the locale's list format. Journal lines: kind `payments`, on the order, with the refund's id, cause, amount and reason; never a number.

## Security Questions (for the STRICT review)

- Can one dispute, or one late payment, be paid back twice, or an order be both refunded and released?
- Can a refund leave to a number other than the one that paid?
- Can a reader or a shop change an amount: by the items of a dispute, by a second dispute, by a quantity?
- Can a refund take money of another order or another shop?
- Can the routes show one reader's refund to another, or the number to the shop?

## Test Plan

- **Unit:** R1 to R9 by the rule; each `orderOutcome` to its cause (a new value must not compile); the number's three reasons.
- **e2e:** criteria 1 to 8, 11, 12, 15, 16, 18, with 08-14's simulated provider and a test clock.
- **Races (9, 10), a transaction held open each time:** release against refund, both orders; two jobs; suspension; « Accepter » and the handover (the shop's row held shared by both); deletion of the account; the hook against the job.
- **Migration (14):** plain SQL on a scratch database; the rollback through `psql -f`.
- **Break on purpose, and see a test fail:** the origin's unique index dropped; `refundBookedAt` not read; the order's lock removed; the shop's row taken `FOR NO KEY UPDATE`; the shop's fee added to the reader's refund; delivery given back in a partial; `refundedFees` called without what was refunded before (R8); `REFUND_SETTLED` under the refund's id; the whole amount booked after R9; `SUSPENSE` not checked; « whole » computed from what was received (paid twice); the escrow left open when nothing is held; the shop missing on a `REFUNDS_PENDING` line; Orange sent with the switch off; `maySend` not reading the ledger; `closedWhere` without its refund line.
- **Web:** each state, both languages. Browser (`cdt`): pay, dispute, agree, wait two minutes, read the three pages.

## Read again as an attacker (01/01/2027)

| Tried | Found | Now |
|---|---|---|
| Refund and release crossing | Both lock the order, then the escrow | One order of locks; criterion 9 |
| The shop accepts while the refund is written | Shop then order, against order then shop: a deadlock with a strong lock | Shared lock |
| One dispute, two causes | The old unique pair let it through | Origin unique |
| A late payment refunded before 08-04 booked it | `SUSPENSE` would go the wrong way | Waits for the balance |
| The reader changes their number between two tries | The refund would go to the newer number | `NUMBER_UNKNOWN` unless the paid try is the last |
| Crash between the refund and its sending | One commit for both | Crash table |
| Partly sent, then refused | The whole amount booked, or nothing | R9 |
| An unknown sending the owner later says was paid (story « doubtful operations ») | The ledger no longer owes it, the `Refund` row still does: it would be sent again | `maySend` compares the two, exactly |
| A refund nobody can send | It slept silently: 08-14 does not alert on a failure | The job's alert, every 24 h |
| A dispute older than the job's window | A date window would forget it | The work list is the open escrow |
| Whole refund, then the shop still hands over | The reader has both; the shop loses | The shop is told here; 08-20 cancels the order |

## Cross-review (01/01/2027)

- « Whole » is what the ledger still holds, checked against `escrowParts`; « received less refunds » was wrong for an order paid twice.
- The escrow is closed `REFUNDED` whenever nothing is left held: 08-13 expects it, else it stayed open for ever (all books, no delivery).
- `refundBookedAt` null is asked by the job only: 08-20's refund of the rest (R6) was impossible.
- The shared lock on the shop is **right**, 08-04's note and the old spec are wrong; read in the code, kept as it is.
- `FAILED` → `PAID` added for 08-17's step.
- Pointers: unknown sendings are 08-17, fees 08-16.

## Acceptance Traceability

1. `apps/api/test/refunds.e2e-spec.ts`::criteria 1 and 4 (N1, N2); `apps/api/src/payments/refunds/refund-rule.spec.ts`::R1, R2
2. `apps/api/test/refunds.e2e-spec.ts`::criterion 2 (R3, R4; R5; paid twice); `apps/api/src/payments/refunds/refund-rule.spec.ts`::R3, R4, R5. Paid twice: both refunds are booked (31 380 F), the dispute's one waits (`NUMBER_UNKNOWN`), the other is sent
3. `apps/api/test/refunds.e2e-spec.ts`::criteria 3 and 11; ::criterion 3: a collection not yet set aside; `apps/api/src/payments/refunds/refund-rule.spec.ts`::every outcome has its cause
4. `apps/api/test/refunds.e2e-spec.ts`::criteria 1 and 4
5. `apps/api/test/refunds.e2e-spec.ts`::criterion 5 (403 and the alerts; R9)
6. `apps/api/test/refunds.e2e-spec.ts`::criterion 6
7. `apps/api/test/refunds.e2e-spec.ts`::criterion 7
8. `apps/api/test/refunds.e2e-spec.ts`::criterion 8; `apps/api/src/payments/refunds/refund-rule.spec.ts`::the number's reasons
9. `apps/api/test/refunds.e2e-spec.ts`::criterion 9 (already released; release against a refund being written)
10. `apps/api/test/refunds.e2e-spec.ts`::criterion 10 (suspension; the shop's own write, as « Accepter » and the code; dispute being settled and account deletion; a checkout; the hook against the job and the release)
11. `apps/api/test/refunds.e2e-spec.ts`::criteria 3 and 11
12. `apps/api/test/refunds.e2e-spec.ts`::criterion 12; `expectLedger` (`apps/api/test/fixtures/ledger-world.ts`) after every test
13. `apps/api/test/refunds.e2e-spec.ts`::criterion 13 (ledger owes less; a crash before the commit and in the hook)
14. `apps/api/test/migrations/refunds.e2e-spec.ts` (guards and both rollbacks)
15. `apps/api/test/refunds.e2e-spec.ts`::criterion 15
16. `apps/api/test/refunds.e2e-spec.ts`::criterion 16
17. `apps/web/__tests__/order-refunds.test.tsx`, `order-escrow.test.tsx`, `disputes.test.tsx` (texts, both languages); seen in a browser at 390 and 1440 px, `/fr` and `/en` (tasks.md, « Browser »)
18. `apps/api/test/refunds.e2e-spec.ts`::criterion 15 (no `POST` on the three routes); the routes are `GET` only

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

- **Stop first:** there is no switch for the job itself: `MONEY_OUT=off` stops the sending, refunds go on being booked. Then wait until no `REFUND` disbursement is unfinished.
- **Code only:** revert. 08-13 goes on holding each order whose refund is owed and not booked: nothing is paid to the wrong person. 08-06's payouts go on: a queued or sent refund still counts in the day's room.
- **Down migrations, in this order:**
  1. `prisma/rollbacks/20270101110100_refund_notifications.down.sql`, right before the reverted code starts: removes the `REFUND_SENT` messages (the reverted code does not know them) and its `_prisma_migrations` row. The enum label stays.
  2. `prisma/rollbacks/20270101110000_refunds.down.sql`, once the reverted code is up, one `DO` block: refuses if `Refund` has one row (correct forward then), else drops both tables, triggers, functions and types, and removes the `_prisma_migrations` row.

## Review findings

### Round 1 — FAIL (independent, Sonnet 5.6 high, 01/01/2027; no wrong movement of money found)

- [x] P2 `docs/launch-checklist.md` lacks this story's three `## Human to-do` lines — fix: `node scripts/launch-checklist.mjs`, commit. Done: regenerated with the merge of develop (86c5a930); `node scripts/launch-checklist.mjs` changes nothing.
- [x] P3 `apps/web/components/cart/order-view.tsx:93` — an order still `PENDING_PAYMENT` whose payment is `REFUND_DUE` shows « Suivre le paiement », which does nothing, and « held until » — fix: neither in that case, web test. Done: `order-refunds.test.tsx` « an order still awaiting payment whose money is given back (in progress / refunded)… ».
- [x] P3 `refunds.service.ts:133`, this plan line 83 — cite `ORDER.md`, which is not in the repository — fix: name the rule itself, or a file that exists. Done: both name the rule itself (no test: comment and text).
- [x] P3 `messages/*.json` `adminDisputes…money` — « the refund leaves by itself » is false for an Orange number, an unknown number or an amount above the limits — fix: say when it waits for the owner (fr, en). Done: `admin-disputes.test.tsx` « one dispute: the order's steps… ».
- [x] P3 `refund-sweeps.service.ts:101`, `sendWaiting` — a large `DAILY_LIMIT` refund can be passed for ever by newer small ones — fix: oldest first, and nothing newer goes before it while it could fit in an empty day; one larger than the whole limit never holds the others. Test over several days. Done: `refunds.e2e-spec.ts` « the day’s limit: the refund that has waited longest goes first… » and « …a refund above the whole of it holds no other ».
- [x] P3 criterion 10 — add the reviewer's probes to the suite: a checkout during a refund, the hook against the job and the release. Done: `refunds.e2e-spec.ts` « criterion 10: a checkout at the same shop… » and « criterion 10: the job and the release wait for the hook… ».
- [x] P3 proof scan — test removed in `disputes.test.tsx:164`: restore it, or explain under `## Test Exemption`. Done: explained under `## Test Exemption` (tasks.md).
- [~] P3 day's limit not protected on the payout side, `roomLeft` without a lock across two jobs: same safe failure (the gate stops, nothing is lost); 08-06 counts queued refunds and keeps 10 %. « Relancer » of a HELD refund: 08-20.

### Round 2 — FAIL (independent, Opus 5.6, 01/01/2027; no wrong movement of money, round 1 all fixed)

- [x] P2 `fr.json:4972`, `en.json:4972` (`adminDisputes…confirm.description`) — the last confirmation says « Aucun argent ne bouge ici » though a refund then leaves — fix: say what really happens, with the same exceptions as the panel; assertion in `admin-disputes.test.tsx`. Done: `admin-disputes.test.tsx` « « Rembourser ces livres » with a reason, confirmed in the overlay… » and « « Ne pas rembourser » offers… » (the confirmation ends with the panel’s words, or « Rien n’est remboursé »).
- [x] P3 a ready order refunded whole can still be handed over (the reader keeps the money and gets the book) — fix, screens only, cancelling stays in 08-20: `parcel-view.tsx` hides « Remettre le colis » and shows the warning in its place; `order-view.tsx` hides the code. Web tests. Done: `order-refunds.test.tsx` « a ready order refunded whole… » (no handover, no code; kept after a partial one or a second payment given back).
- [x] P3 launch checklist: payment opens to readers after 08-20 too, not only 08-07 and 08-17 — fix in this story's `## Human to-do`, regenerate. Done: a line in `## Human to-do`, checklist regenerated (no test: text; `node scripts/launch-checklist.mjs --check`).
- [x] P3 `refunds.service.ts` `room()` — a refund whose sending keeps throwing blocks all newer ones — fix: one that just threw no longer counts as older until it is tried again; e2e; say the case in the runbook. Done: `refunds.e2e-spec.ts` « the day’s limit: a refund whose sending keeps throwing holds no newer one… »; Decisions; runbook.
- [x] P3 `fr.json:4842`, `en.json:4842` (`disputes.refund.later`) and the comments in `reader-dispute.tsx:33`, `lib/disputes.ts:96` — out of date. Done, with the same comment at `shop-dispute.tsx:161` (no test: text and comments).
- [~] P3 `docs/launch-checklist.md:148` cites `ORDER.md`: line of 08-06, fixed there.

### Round 3 — PASS (orchestrator's check of the last fixes)

The round 2 fixes (18523a43, 44b3a9a4) were read line by line by the orchestrator and accepted; the round 2 reviewer asked for no third full round.
