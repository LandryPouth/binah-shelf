# Plan — Story 08-20

## Implementation Context

Files, API (`apps/api`):
- `src/orders/{order-transitions,order-timeline}.ts` + specs, the seller's parcels (`SHOP_VISIBLE`, `SOLD_STATUSES`: read each use), new `src/orders/cancel-paid.ts`, `public/index.ts`;
- new `src/inventory/sale-return.ts` (beside `stock-holds.service.ts`, its `lockCopies` and `lockSummary`), `public/index.ts`; the stock history's labels;
- `src/payments/refunds/`: `refunds.service.ts` (the whole refund by hand, cancel on a dispute's whole refund), new `refund-desk.service.ts`, `seller-cancel.controller.ts`, `refund-desk.dto.ts`; `payments.module.ts`, `public/index.ts`;
- new `src/admin/refunds.controller.ts`; the late orders' routes beside 08-13's;
- `src/ledger/`: the kind `REFUND_CLOSED`; `src/ledger/ledger-writes.spec.ts` (`GUARDS_OFF` list); `test/migrations/ledger.e2e-spec.ts` (`PLANNED`, the two counts); 08-04's spec, « What each entry may write », one line;
- notifications: three kinds; journal: five codes; error codes: `ORDER_NOT_CANCELLABLE`, `ORDER_IN_DISPUTE`, `REFUND_TOO_SOON`, `REFUND_NOT_ALLOWED`, `REFUND_TOO_OLD`, `REFUND_BOOKS_DIFFER`;
- `prisma/schema.prisma`, four migrations, their rollbacks; `docs/ops/runbook.md`, legal register (a number typed by the owner);
- `test/cancel-paid.e2e-spec.ts`, `test/refunds-desk.e2e-spec.ts`, `test/refunds-desk-races.e2e-spec.ts`; `test/fixtures/ledger-world.ts`; OpenAPI regenerated.

Web (`apps/web`): `lib/admin-nav.ts` (the « Argent » tab, if no story has added it yet: ORDER.md); seller's parcel (button, dialog), order's page (`UNPAID` no longer holds a paid `CANCELLED`), reader's list, late orders, `admin/money/refunds/page.tsx`, `components/admin/money/refund-*.tsx`, `messages/{fr,en}.json`.

Search anchors: `CANCELLED` (every use, API and web), `convertHolderToSaleIn`, `StockMovement_held_shape`, `binah_ledger_check_transaction`, `OWN_ORDER`, 08-07's transaction, 08-19's page.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a cancel without its refund; an amount typed by anyone; a second writing of the whole refund; a lock on the shop stronger than `FOR SHARE`; a second edit of the ledger's function than the added line.

## Model

1. `20270101130000_refund_closed_kind`: `ALTER TYPE "LedgerOriginKind" ADD VALUE 'REFUND_CLOSED'`, alone.
2. `20270101130100_refund_closed_rule`: the whole `binah_ledger_check_transaction` of the **last** migration that wrote it, as `CREATE OR REPLACE`, its `SET search_path = pg_catalog, public, pg_temp` included, plus one line in `CASE kind`: debit `REFUNDS_PENDING`, credit `PLATFORM_REVENUE`.
3. `20270101130200_paid_cancellation`: `OrderEscrow.refundNoticeAt`; `Refund.closedReference` (4 to 80 characters, exactly when `CLOSED`); `StockMovement_held_shape` replaced (`NOT VALID`, then `VALIDATE`): `CANCELLATION` has `delta ≥ 1`, `heldDelta = 0`, a reservation; the other types as today; unique partial index on `reservationId` where the type is `CANCELLATION`. Check first that no `CANCELLATION` row exists: none is written today.
4. `20270101130300_cancellation_notifications`: three `NotificationKind` values.

`HANDED_OVER` → `CANCELLED` is refused by the `UPDATE`'s own `WHERE`, under the order's lock. No database rule holds the order's status today, and this story adds none.

A copy at its ceiling: `delta` = what fits; nothing fits: no movement.

### States added

| What | From → to | When | Ledger |
|---|---|---|---|
| Order | `PAID`, `ACCEPTED` → `CANCELLED` | shop, owner, dispute | with `REFUND_OWED` |
| Order | `READY_FOR_HANDOVER` → `CANCELLED` | owner, dispute | with `REFUND_OWED` |
| Refund | `FAILED`, `WAITING_OWNER` → `QUEUED` | « Renvoyer » | — |
| Refund | `HELD` → `QUEUED` | « Relancer » | — |
| Refund | `QUEUED`, `HELD` → `FAILED` | « Annuler l’envoi » | `REFUND_SETTLED` for a part already paid |
| Refund | `FAILED`, `WAITING_OWNER` → `CLOSED` | « Remboursé autrement » | `REFUND_CLOSED` |

## Design

### Cancel and refund, one transaction

Order `FOR UPDATE` → shop `FOR SHARE` → (disputes read) → copies in id order → `lockSummary` → `OrderEscrow` → `cancelPaidIn` → stock → 08-07's steps 4 to 9 (amount, `Refund`, `queue()`, ledger, escrow closed, journal) → messages.

- The shop's route starts with `ownApprovedShop` (the shop, shared), as every seller's write; the owner's and the job's start with the order. Both are safe because the shop's lock is shared everywhere but in a suspension and a payout, which take no order and no copy (08-07, « Why shared »).
- Copies, then `lockSummary`, as `markPaid` does: the books' keys come last, in their own order.
- The refund's origin is the **order**, for `SHOP_CANCELLED`, `NOT_HANDED_OVER_7D` and `OWNER`: one whole refund by hand per order, for ever, in the database.
- A second click finds `CANCELLED` and this refund: the same answer, nothing written.

### The refunds page: two lock orders

- **Renvoyer a failed one** (`retryOf`), **Relancer**, **Annuler l’envoi**: 08-14's door first, then the order, then the refund, which is checked again: still that state, still that disbursement, still that sum. Else everything is rolled back. The sum is read before the door, and proved after it.
- **Renvoyer a waiting one**: it has no disbursement, so it is a first refund: order → shop → refund → `queue()`.
- **Remboursé autrement**: order → refund → ledger. It touches no disbursement. Against « Renvoyer », the refund's state decides; no cycle, since this one never waits for a disbursement.
- A new number: nine digits, its operator read by the same function as everywhere; `REFUND_TO_ORANGE` does not stop the owner here: they have asked the reader.

### At the same time

| Meets | Result |
|---|---|
| The reader's code being typed (handover) | The order's row: handed over, the cancel is refused; cancelled, the code is refused |
| Release (08-13) | The order's row. Not handed over: nothing to release |
| 08-07's job on the same order | The order's row: the second finds the escrow closed |
| A cart hold, a correction on the same copies | The copies' rows, in id order |
| A checkout, a settlement (copies, then the shop shared, then the books' keys) | The copies' rows; the shop is shared on both sides |
| A suspension (the shop, then the books' keys) | It waits on the shop's row, or this waits for it |
| « Renvoyer » twice | 08-14: `ALREADY_RETRIED` → 409 |

As the checkout does, the whole transaction runs once more if Postgres still broke a deadlock (`onceMoreIfCrossed`): nothing was written. The races must pass without it being needed (the test counts the reruns: 0).

### What a crash leaves

Each action is one commit. Before it: nothing. After it: 08-14 sends, the outbox tells. The one-time catch-up of 08-07's orders cancels one order per transaction, and looks again the next minute.

### With story-08-17-doubtful-operations

There the owner may say that an unknown or cancelled sending was in fact paid. It writes `PAYOUT_FOUND_PAID` under the disbursement, and **08-17's own step** of the `REFUNDS` job brings the `Refund` row up to date. Nothing to write here for it. `REFUND_BOOKS_DIFFER` keeps the money still until that step has run.

Both stories write the ledger's function again. Planned order: 08-17, then this one; the second copies the first's text, adds its own line, and counts `PLANNED` again: 12 kinds × 11 accounts × 2 = 264 cases, 37 accepted. If this one merges first: 10 × 9 × 2 = 180, 29 accepted.

## Decisions

« Assumption (owner absent, 01/01/2027) » unless said.

- **« Annuler » stops at « Accepted » for the shop.** Ready means the reader may be on the way; then the owner or a dispute decides.
- **Reasons from a list, no free text**: no number or address can pass to the reader (owner's decision 12/12, 07-06).
- **`BOOK_MISSING` gives no stock back**, against « the stock comes back »: selling the same missing book again would make a second refund.
- **48 h counted from the notice, not from day 7**: the shop always has two full days. Earliest refund: day 9.
- **A suspended shop is not notified**: it cannot hand over by itself. Question for the owner.
- **« Remboursé autrement » is the only way to close** a refund without sending it. « Close with a reason and pay nothing » (old `OWNER_DECIDES`) would keep a reader's money.
- **No job refunds a late order** (owner's decision: they tap « Rembourser »).

## Screens

| Where | fr | en |
|---|---|---|
| Parcel, button | Annuler la commande | Cancel the order |
| Dialog | Annuler cette commande ? Le lecteur est remboursé de {amount}. C’est définitif. | Cancel this order? The reader is refunded {amount}. This is final. |
| Reasons | Un livre manque / Un livre est abîmé / Je ne peux pas livrer / Autre raison | A book is missing / A book is damaged / I cannot deliver / Another reason |
| Buttons | Annuler et rembourser / Garder la commande | Cancel and refund / Keep the order |
| Done | Commande annulée. Le lecteur est remboursé, vos livres sont remis en vente. | Order cancelled. The reader is refunded, your books are on sale again. |
| Done, missing | Commande annulée. Corrigez le stock du livre manquant ; les autres ne sont pas remis en vente tout seuls. | Order cancelled. Correct the stock of the missing book; the others do not go back on sale by themselves. |
| `ORDER_NOT_CANCELLABLE` | Cette commande ne peut plus être annulée ici. | This order can no longer be cancelled here. |
| `ORDER_IN_DISPUTE` | Un litige est en cours sur cette commande : c’est lui qui décide. | A dispute is open on this order: it decides. |
| Order and list, status | Annulée, remboursement en cours / Annulée et remboursée | Cancelled, refund in progress / Cancelled and refunded |
| Order, line | {shop} ne peut pas honorer cette commande. | {shop} cannot fulfil this order. |
| Order, line (owner) | Binah Shelf a annulé cette commande, jamais remise. | Binah Shelf cancelled this order, which was never handed over. |
| Stock history | Commande annulée | Order cancelled |
| Late orders, button 1 | Prévenir la boutique | Notify the shop |
| after it | Boutique prévenue le {date}. Remboursement possible à partir du {at}. | Shop notified on {date}. Refund possible from {at}. |
| button 2 | Rembourser | Refund |
| Dialog | Rembourser {amount} au lecteur et annuler la commande {ref} ? | Refund {amount} to the reader and cancel order {ref}? |
| `REFUND_TOO_SOON` | La boutique a 48 h pour répondre : attendez le {at}. | The shop has 48 hours to answer: wait until {at}. |
| `REFUND_NOT_ALLOWED` | Cette commande a changé entre-temps : la page se met à jour. | This order has changed meanwhile: the page is updating. |
| Refunds page, title | Remboursements | Refunds |
| Empty | Aucun remboursement n’attend de décision. | No refund is waiting for a decision. |
| Why | Numéro Orange : demandez au lecteur s’il est bien à lui. / Nous ne sommes pas sûrs du numéro qui a payé. / Plus de 500 000 F : à rembourser autrement. / L’opérateur a refusé. / L’opérateur a refusé ce numéro. / Envoi annulé par vous. | Orange number: ask the reader whether it is theirs. / We are not sure which number paid. / More than 500,000 F: refund it another way. / The operator refused. / The operator refused this number. / Sending cancelled by you. |
| Why, held | the texts of 08-19 for each held reason (`ORIGIN_REFUSED`, `IDENTIFICATION`, `INVALID_REQUEST`, `TRIES_EXHAUSTED`, `NOT_SENT`, `ABOVE_DAILY_LIMIT`, `UNKNOWN`), one shared component; merged before 08-19, this story creates it | |
| Buttons | Renvoyer / Relancer / Annuler l’envoi / Remboursé autrement | Send again / Resume / Cancel the transfer / Refunded another way |
| Dialog, send | Envoyer {amount} au {number} ? | Send {amount} to {number}? |
| its field | Autre numéro, confirmé avec le lecteur | Another number, confirmed with the reader |
| Dialog, other way | Vous avez déjà rendu {amount} au lecteur vous-même ? Rien ne partira d’ici. | Have you already given {amount} back to the reader yourself? Nothing will leave from here. |
| its field | Référence (numéro de transaction, reçu) | Reference (transaction number, receipt) |
| `REFUND_TOO_OLD` | Plus de 30 jours ont passé : remboursez autrement. | More than 30 days have passed: refund it another way. |
| `REFUND_BOOKS_DIFFER` | Une partie de cet argent est déjà comptée comme envoyée. Vérifiez les envois sans réponse avant d’agir. | Part of this money is already counted as sent. Check the transfers without an answer before acting. |
| Reader, closed | {amount} remboursés le {date} par Binah Shelf. | {amount} refunded on {date} by Binah Shelf. |
| `OWN_ORDER` | Vous êtes l’acheteur ou la boutique : un autre administrateur s’en occupe. | You are the buyer or the shop: another administrator handles it. |
| « À traiter » | {count, plural, one {# remboursement attend} other {# remboursements attendent}} votre décision | {count, plural, one {# refund is} other {# refunds are}} waiting for your decision |
| WhatsApp `order_cancelled_paid` | Votre commande {1} est annulée. {2} vous sont remboursés sur le numéro qui a payé. | Your order {1} is cancelled. {2} is being refunded to the number that paid. |
| `refund_notice` | La commande {1}, payée, n’est pas remise. Sans remise d’ici 48 h, le lecteur sera remboursé. | Order {1}, paid, has not been handed over. Without a handover within 48 hours, the reader will be refunded. |
| `order_refunded_shop` | La commande {1} est annulée et remboursée au lecteur : ne remettez pas le colis. | Order {1} is cancelled and refunded to the reader: do not hand the parcel over. |
| Journal | Commande payée annulée / Boutique prévenue avant remboursement / Remboursement décidé / Remboursement renvoyé / Remboursé autrement | Paid order cancelled / Shop notified before a refund / Refund decided / Refund sent again / Refunded another way |

## Security Questions (for the STRICT review)

- Can a shop cancel after the handover, or cancel another shop's order?
- Can an order be cancelled without a refund, or refunded twice by two roads?
- Can stock come back twice, or for a book that was handed over?
- Can the owner's typed number be used by anyone else, read in a log, or sent without a reason?
- Does any screen still read a paid `CANCELLED` order as « never paid »?

## Test Plan

- **Unit:** transitions, the timeline of a paid and an unpaid cancelled order, `delta` at the ceiling.
- **e2e:** criteria 1 to 5, 7 to 13, 15, 16. **Races (6, 10, 11, 14)**, a transaction held open each time.
- **Migration:** on a scratch database with real rows of each movement type; `PLANNED` has the new kind; each rollback through `psql -f`.
- **Break on purpose:** the shop's row taken `FOR NO KEY UPDATE`; `lockSummary` left out; the partial unique index dropped; the cancel committed before the refund; `BOOK_MISSING` giving stock back; the 48 h counted from day 7; the sum not proved after the door; `REFUND_CLOSED` crediting cash; `UNPAID` still holding a paid `CANCELLED`.
- **Web:** every text. Browser (`cdt`): cancel as a shop; notify then refund with the clock moved; refuse a refund in the simulator, send it to another number.

## Read again as an attacker (01/01/2027)

| Tried | Found | Now |
|---|---|---|
| The shop cancels, keeps the reader's money outside | The reader is refunded; nothing for the shop | C1 |
| Cancel and dispute at once | Two whole refunds under two origins | The escrow is closed by the first; the order's row decides |
| « Renvoyer » after « Remboursé autrement » | The state refuses; the order is never owed again | Criterion 11 |
| « Renvoyer » on a part already sent | The whole sum would leave | Only what is owed, proved after the lock |
| Owner clicks twice | `ALREADY_RETRIED`; origin unique | Criteria 1, 10 |
| Checkout of the same last copy during the cancel | A strong lock on the shop would deadlock | Shared; criterion 14 |

## Cross-review (01/01/2027)

- The refund of the rest after a partial one (C3) asks for an open escrow, not for `refundBookedAt` null: 08-07's step 3 refused it.
- The step for a refund found paid belongs to 08-17 alone; the « second to merge » rule is gone.
- Guichet routes answer 404 signed out (D2), not 401.
- The refunds page had no text for a held refund: 08-19's are shared.
- Walk counts for both orders of merge; migrations `20270101130000` to `130300`, after 08-17's.
- Unknown sendings: 08-17, not 08-09. « Argent » tab: one rule.

## Acceptance Traceability

(one line per criterion, filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

- **Code only** is refused once one paid order is cancelled: the old pages would read it as « never paid ». Then go forward, not back.
- **Before that:** revert, then the down scripts of migrations 2 and 3, in reverse order. Each refuses if a `REFUND_CLOSED` entry, a `CANCELLATION` movement, a notice or a reference exists. The enum values stay; the ledger's function goes back to its former text.
