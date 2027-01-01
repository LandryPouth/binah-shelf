# Plan — Story 08-16

## Implementation Context

API (`apps/api`):
- migration `20270101020000_owner_entry` and its `.down.sql`; `schema.prisma`;
- new `src/payments/owner-entries/{owner-entries.service,owner-entry-rule,owner-entry.dto}.ts` (+ specs), `src/payments/owner-share.ts` (created here unless 08-09 did); `payments.module.ts`, `public/index.ts`; `payments-writes.spec.ts` (only `payments` writes `OwnerEntry`);
- `src/ledger/ledger-reads.ts` (`owedByShops`, unless 08-09 made it), `ledger/public`;
- `src/orders/fee-facts.ts` and `orders/public`: `expectedProviderFeeXaf(db, from, to)`, on `paidAt`;
- new `src/admin/owner-entries.controller.ts`, `admin.module.ts`, `journal-kinds.ts`, `journal.presenter.ts` (subject `OwnerEntry`); `packages/shared/src/{audit,errors}.ts`; `common/errors/error-codes.ts`; `roles-coverage.spec.ts`; `legal-register.spec.ts`;
- tests `test/owner-entries.e2e-spec.ts`, `test/migrations/owner-entry.e2e-spec.ts`; OpenAPI regenerated.

Web: `app/[locale]/(admin)/admin/money/entries/page.tsx`, `components/admin/money/{owner-entries,entry-form}.tsx`, `lib/owner-entries.ts`, `lib/{navigation,admin-nav,client-messages}.ts`, `messages/{fr,en}.json`.

Search anchors: `PricingSettings.change` (lock, reason, journal), `PricingSettingsPanel` (two steps in one overlay), `Ledger.post`, `totals`, `databaseNow`, `order-cursor`, `CharLength`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: an UPDATE of a row; a free choice of account or side; an amount in the web other than the one typed; a call to MMGate.

Size: about 1 150 changed lines without tests.

## Model

```prisma
enum OwnerEntryKind { FEE WITHDRAWAL }

/// What the owner records of money that moved outside the application (story 08-16). Append-only: a
/// mistake is answered by a row that undoes it. Its id is the ledger entry's origin.
model OwnerEntry {
  id          String         @id @db.Uuid        // chosen by the page: the same tap twice is one row
  kind        OwnerEntryKind
  amountXaf   Int
  periodFrom  DateTime?      @db.Date
  periodTo    DateTime?      @db.Date
  reversesId  String?        @unique @db.Uuid    // relation to itself, Restrict
  reason      String
  createdById String         @db.Uuid
  createdAt   DateTime
  @@index([createdAt, id])
}
```

CHECKs: amount from 1 to 100 000 000; `("kind" = 'FEE') = ("periodFrom" IS NOT NULL AND "periodTo" IS NOT NULL)` and `"periodFrom" <= "periodTo"`; reason of 10 to 300 characters. Triggers: no UPDATE, DELETE or TRUNCATE, by a function of this table (not the ledger's). Insert trigger: a reversing row has the kind, amount and days of the first, and the first reverses nothing.

`lock_timeout` 5 s. New table only: no other table is locked.

## Design

### One write

One `READ COMMITTED` transaction: advisory lock `owner-money` → the row by id (found: compare, `already` or 409) → the 24 h check → the days' check → `totals(tx)` and `owedByShops(tx)`, read after the lock → the bound → `INSERT OwnerEntry` → journal → `Ledger.post`, last.

| At the same time | Who waits | Result |
|---|---|---|
| Two withdrawals, a fee and a withdrawal, two undos | `owner-money` | One after the other, each with the figures of the first |
| The same id twice | `owner-money`, then the key | The second answers `already` |
| A release (08-13) | nobody | Revenue only grows: the bound read is too low, never too high |
| A payout confirmed (08-06) | nobody | Cash goes down, « à vous » does not: our share is not in a payout. The cash bound may be read a moment too high; the next write reads it |
| A refund after a release (08-07, 08-15) | nobody | Revenue may go down just after: « à vous » reads 0 and says how much it is short |
| The night's comparison (08-09) | nobody | It sees the cash move and reads again |

Later stories that write with the owner's hand (08-17, 08-18) take the same lock, last, after every row lock.

### Lines

| Kind | Debit | Credit | Undone |
|---|---|---|---|
| `FEE` | `PROVIDER_FEES` | `PROVIDER_CASH` | the reverse |
| `WITHDRAWAL` | `OWNER_WITHDRAWN` | `PROVIDER_CASH` | the reverse |

They are 08-04's closed list: **no migration of the ledger**.

## Decisions

« Assumption (owner absent, 01/01/2027) » unless said.

- A row of our own beside the ledger's: the ledger keeps no reason, no day and no person.
- Record the withdrawal **before** doing it at MMGate: the page says so. Recorded after and above the limit, it is refused, as 08-04 asks.
- An undo is whole. A part would need a second count of « what is left »; the right amount is typed again.
- The expected fee warns, it never blocks: the real fee is the one of the dashboard.
- Days that overlap are refused: the likeliest mistake is the same week booked twice.
- The second factor is the desk's (12 h, rule D3). No new code at each record: nothing leaves MMGate from here.

## Screens

390 px and 1440 px, `/fr` and `/en`. Namespace `ownerEntries`. Page `/admin/money/entries`, reached from « Argent ».

| Place | fr | en |
|---|---|---|
| Eyebrow / title | Guichet · Argent / Frais et retraits | Desk · Money / Fees and withdrawals |
| Lead | Ce que MMGate a pris et ce que vous avez retiré. Cette page l’écrit au grand livre ; elle n’envoie rien. | What MMGate took and what you withdrew. This page writes it in the ledger; it sends nothing. |
| Your share | À vous : {amount} | Yours: {amount} |
| Short | Il manque {amount} : ne retirez rien pour l’instant. | {amount} is missing: withdraw nothing for now. |
| Buttons | Enregistrer des frais / Enregistrer un retrait | Record fees / Record a withdrawal |
| Fee form | Du / Au / Commissions lues dans le tableau de bord MMGate / Pourquoi | From / To / Commissions read on MMGate’s dashboard / Why |
| Expected | Attendu d’après vos taux : {expected}. Écart : {gap}. Un écart est normal : MMGate prend aussi des frais sur la livraison et les remboursements. | Expected from your rates: {expected}. Gap: {gap}. A gap is normal: MMGate also takes fees on delivery and refunds. |
| Withdrawal form | Montant retiré / Pourquoi / Enregistrez-le ici avant de le faire chez MMGate. | Amount withdrawn / Why / Record it here before you do it at MMGate. |
| Confirm | Enregistrer {amount} de frais ? / Enregistrer un retrait de {amount} ? / À vous : {before} → {after} / Retour / Enregistrer | Record {amount} of fees? / Record a withdrawal of {amount}? / Yours: {before} → {after} / Back / Record |
| `ABOVE_YOUR_SHARE` | Vous pouvez retirer {amount} au plus. Si vous avez déjà retiré plus, remettez la différence chez MMGate. | You can withdraw {amount} at most. If you already withdrew more, put the difference back at MMGate. |
| `PERIOD_OVERLAP` | Des frais sont déjà enregistrés pour une partie de ces jours. | Fees are already recorded for some of these days. |
| `PERIOD_NOT_OVER` | Choisissez des jours terminés : hier au plus tard. | Choose days that are over: yesterday at the latest. |
| Fees late, in the withdrawal form | Les frais MMGate ne sont pas enregistrés depuis le {date}. Faites-le d’abord : il vous reste peut-être moins. | MMGate fees have not been recorded since {date}. Do it first: you may have less left. |
| `SAME_ENTRY_RECENTLY` | Vous avez déjà enregistré {amount} aujourd’hui ou hier. Est-ce une autre opération ? / Oui, une autre | You already recorded {amount} today or yesterday. Is it another one? / Yes, another one |
| Above the cash | C’est plus que ce qu’il y a chez MMGate d’après notre grand livre : {amount}. | That is more than MMGate holds by our ledger: {amount}. |
| Row | Frais MMGate · du {from} au {to} / Retrait / Annulé le {date} / Annule la ligne du {date} | MMGate fees · {from} to {to} / Withdrawal / Undone on {date} / Undoes the line of {date} |
| Undo | Annuler cette ligne / Annuler {amount} ? La ligne reste, une ligne inverse est ajoutée. | Undo this line / Undo {amount}? The line stays, a reverse line is added. |
| Already undone | Cette ligne est déjà annulée. | This line is already undone. |
| Saved / empty / failed | Enregistré. / Rien d’enregistré pour l’instant. / Rien n’a été enregistré. Réessayez. | Recorded. / Nothing recorded yet. / Nothing was recorded. Try again. |
| Journal | Frais MMGate enregistrés / Retrait enregistré / Ligne annulée | MMGate fees recorded / Withdrawal recorded / Line undone |

« Retry » after a failure sends the same id.

## Security Questions (for the STRICT review)

- Can a withdrawal be written from money held for a reader or due to a shop?
- Can one tap, a replay or two tabs write twice?
- Can an undo give back more than was booked, or be undone?
- Can the client choose an account, a side, a date of writing or another person's id?

## Test Plan

- Unit: the rule on W0 to W5, the days' overlap, `ownerShare` (a shop's debt taken off; a sum above 2^31).
- e2e: 1 to 9, 11, 12; races with one transaction held open.
- Migration: 10, the rollback, a second apply.
- Break on purpose: the lock removed (3 must fail); totals read before the lock; the unique `reversesId` dropped; the id made by the server (6); the cash bound removed; the shops' debts left in « à vous ».
- Web: each text, the two steps, the kept id. Browser: 390/1440, fr/en.

## Cross-review (01/01/2027)

- Nothing wrong found: amounts W0 to W5 worked out again by hand, the lock `owner-money` is last, no migration of the ledger. Only needs 08-04: can start now.
- Until it is merged, 08-09's « fees not booked » grows each day and hides a real gap: merge it within weeks of the first real payment.

## Acceptance Traceability

1. to 13. (filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the code: the table and the entries stay, and the ledger stays right. The `.down.sql` refuses while `OwnerEntry` has one row (its ledger entries cannot be removed), else drops the table, the type and the function.
