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

### Taken while implementing (assumption, owner absent, 01/01/2027)

Differences with what this plan names, found against the code:

- The request and answer shapes are in `admin/owner-entries.dto.ts`, as 08-12's `pricing.dto.ts` (the answer names the journal's actor), not in `payments/owner-entries/owner-entry.dto.ts`.
- `OwnerEntriesModule` is a module of its own that `admin` imports; `payments.module.ts` is untouched.
- `journal.presenter.ts` needs no change (the subject reads « other »). `legal-register.spec.ts` needs none either: the register (`docs/legal/registre-des-traitements.md`) gained its row.
- `ledger-reads.ts` also has `firstCollectionAt`: from when fees are late while none is recorded.

Choices the plan did not make:

- `GET /v1/admin/money/entries/preview?kind&amountXaf&from&to`, not in the spec: the confirmation's « À vous : avant → après », the expected fee and the gap come from the API, so the page works no amount out. It writes nothing. `expected-fee` stays as specified and is read on a recorded fee's sheet.
- Refusals are 409 with their own code: `ABOVE_YOUR_SHARE` and `ABOVE_CASH` (`details.amountXaf`: the most possible), `SAME_ENTRY_RECENTLY`, `PERIOD_OVERLAP`, `PERIOD_NOT_OVER`, `ENTRY_ID_TAKEN`, `ENTRY_ALREADY_UNDONE`, `ENTRY_NOT_UNDOABLE`; `ENTRY_NOT_FOUND` is 404.
- A POST answers 200 with the first page again.
- A day is chosen in a shadcn `Select` of the 92 days that are over (no date picker of the browser, no new dependency). Older days are offered only back to the first one no fee covers (review round 1).
- A line opens its sheet (« Détail »): reason, author, the comparison with the rates for a live fee, « Annuler cette ligne ».
- One screen text more than the table: « Pas de réponse. Réessayez : la même ligne n’est jamais enregistrée deux fois. » after no answer or a 5xx, where « Rien n’a été enregistré » could be false.
- « Fees late » counts every finished day since the first money received that no live fee covers; more than 7 in all, and the page names the first of them (review round 1).
- The journal keeps « à vous » as the page shows it (never below 0).
- The fee field says « Frais lus dans le tableau de bord MMGate » (« Fees read on MMGate’s dashboard »), not « Commissions lues… » as in the « Screens » table: 08-12’s guard (`service-fee-messages.test.ts`) forbids the word « commission » in new sentences, and the guard is left as it is.
- The guichet’s tabs move into the bar from 1160 px (1101 px before): with the tenth tab, the account’s name was cut to « Ad… » at 1101 px in French. `admin-nav.test.tsx` expects the new value.
- The `CHECK` keeps the reason's length (10 to 300); invisible characters are refused by the API.

### Review round 1 (assumption, owner absent, 01/01/2027)

- Fees late: several short holes count together. A day with no fee at MMGate inside a hole is covered by taking it into a neighbouring record; one with no neighbour free keeps counting (a fee of 0 F cannot be recorded).
- An old hole: the fee form offers the days back to the first uncovered one, however short the hole: the list gives it as `firstUncoveredDay`, apart from the 7-day warning (`feesNotRecordedSince`), and `feeDays` takes it; 92 days otherwise. No new route, no date field. One record still covers 92 days at most, so a longer hole takes several.
- One fee covers 92 days at most on every route (record, preview, comparison), so each recorded fee can be compared. The form says it before asking the API.
- After a write with no answer, « Retour », closing and dismissing read the list again; a sheet shows its line as that list reads it. A read that fails says so, with « Relire », until one succeeds. The record buttons stay enabled.
- The undo's journal line keeps `kind` and `reversesId`. The desk's « Journal » names the kind and, as for every internal id, does not show `reversesId`.
- A lone surrogate in a reason is an invisible character: 400.

### Review round 2 (assumption, owner absent, 01/01/2027)

- A « Plus ancien » answer that arrives after a newer list is dropped, not asked again: the button stays, and a second tap reads from the new end.
- After a lost answer, every later failure of the same form or sheet says « Pas de réponse… », never « Rien n’a été enregistré ».
- `SAME_ENTRY_RECENTLY` and `PERIOD_OVERLAP` read the list again under the form.
- The late-fees sentence names the first uncovered day and no longer says « depuis » (the hole may be in the middle); « Faites-le d’abord » became « Enregistrez-les d’abord », which has something to name.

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
| Fees late, in the withdrawal form | Des jours sans frais enregistrés, le premier : {date}. Enregistrez-les d’abord : il vous reste peut-être moins. | Some days have no fees recorded, the first: {date}. Record them first: you may have less left. |
| `SAME_ENTRY_RECENTLY` | Vous avez déjà enregistré {amount} aujourd’hui ou hier. Est-ce une autre opération ? / Oui, une autre | You already recorded {amount} today or yesterday. Is it another one? / Yes, another one |
| Above the cash | C’est plus que ce qu’il y a chez MMGate d’après notre grand livre : {amount}. | That is more than MMGate holds by our ledger: {amount}. |
| Row | Frais MMGate · du {from} au {to} / Retrait / Annulé le {date} / Annule la ligne du {date} | MMGate fees · {from} to {to} / Withdrawal / Undone on {date} / Undoes the line of {date} |
| More than 92 days | Choisissez {max} jours au plus. | Choose {max} days at most. |
| List not read again | La liste n’a pas pu être relue : elle n’est peut-être pas à jour. / Relire | The list could not be read again: it may be out of date. / Read again |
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

`e2e` is `apps/api/test/owner-entries.e2e-spec.ts`, `web` is `apps/web/__tests__/admin-owner-entries.test.tsx`; test names start with the words given.

1. e2e::AC 1: a withdrawal of 3 000 F; web::a withdrawal: the form, then its confirmation
2. e2e::AC 2: one franc above « à vous »; web::says the most that can be withdrawn
3. e2e::AC 3: a shop owing 3 000 F; e2e::AC 3: two withdrawals of 2 000 F at the same time; `payments/owner-share.spec.ts`
4. e2e::AC 4: a fee is debited to the fees; e2e::AC 4: a fee of 13 620 F; web::a fee: its days
5. e2e::AC 5: the days of two fees never overlap; `payments/owner-entries/owner-entry-rule.spec.ts`
6. e2e::AC 6: the same request sent again; e2e::AC 6: two tabs with the same id; web::a retry after a lost answer; web::the second tap
7. e2e::AC 7: the same id with another content; e2e::AC 7: another id, same kind and amount; e2e::AC 7: an entry of 25 h ago; web::the same amount within 24 h
8. e2e::AC 8: an undo writes the reverse entry; e2e::AC 8: two undos; web::a fee's sheet; web::a line undone; web::undone meanwhile
9. e2e::AC 9: a withdrawal and a fee at the same time
10. `apps/api/test/migrations/owner-entry.e2e-spec.ts`
11. e2e::AC 11: a reader, a seller, a visitor
12. e2e::AC 12: a ledger line that fails or is refused; e2e::AC 12: the row, its journal line and its ledger entry are written by one database transaction
13. web (texts, two steps, drawer); `apps/web/__tests__/admin-nav.test.tsx`::« Argent »; the browser check in tasks.md `## Result`

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the code: the table and the entries stay, and the ledger stays right. The `.down.sql` refuses while `OwnerEntry` has one row (its ledger entries cannot be removed), else drops the table, the type and the function.

## Review findings

### Round 1 — PASS (adversarial, Sonnet)

- [x] P2-1 `owner-entry-rule.ts`, `owner-entries.service.ts`: a hole in the recorded fee periods silences « frais en retard » (money 200 days old, last week recorded: no warning, « à vous » too high). And the page offers 92 days only, so an older hole cannot be filled from it.
- [x] P2-2 `owner-entries.tsx`, `entry-form.tsx`: after a lost answer the page stays stale and can lead to a second record. Re-read on close and « Retour »; a failed re-read is never silent.
- [x] P3 The undo's journal line says neither the kind nor which line.
- [x] P3 `admin/layout.tsx`: comment still says « 1101 px ».
- [x] P3 Three test renames reported by the proof scan: `## Test Exemption`.
- [x] P3 A fee period over 92 days recorded through the API: its sheet cannot read the comparison.
- [x] P3 A lone surrogate in a reason is accepted, then the identical resend answers 409.

### Round 2 — PASS (Opus, full diff at 5480c5ad, 01/01/2027)

- [x] P3 `owner-entries.tsx` `older()`: a slow « Plus ancien » answer overwrites fresh figures and can miss the row that moved page. The `version` guard of `reread()` has no test. Fixed: an outdated answer is dropped. Tests « an older page answered after a newer list is dropped… » (seen red first) and « a list read again and answered after a newer write is dropped » (seen red with the guard removed).
- [x] P3 `entry-form.tsx`, `entry-detail.tsx`: after a lost answer, a later refusal (503, 429) says « Rien n’a été enregistré », which can be false. Fixed on the write, the preview and the undo: « Pas de réponse… » once an answer was lost (tests seen red).
- [x] P3 `entry-form.tsx`: `SAME_ENTRY_RECENTLY` and `PERIOD_OVERLAP` prove another line exists, and the list is not read again. Fixed: both call `onUnanswered()` (tests seen red).
- [x] P3 `uncoveredSince`, `feeDays`: an old fee of 7 days or less, undone while the rest is recorded, can no longer be typed from the page. Fixed: `uncoveredDays` returns the first uncovered day apart from the warning, the list gives it as `firstUncoveredDay` and `feeDays` takes it (rule spec, e2e and web tests seen red).
- [x] P3 « frais non enregistrés depuis le {date} » is loose when the hole is in the middle. Fixed in fr and en (web test seen red).
- [x] P3 `runbook.md`, step 1: nothing says what to do with a day that has no fee. Added.
- [x] P3 `## Human to-do`: recording the fees each Monday is the owner’s task and is not listed. Added to the existing line; `docs/launch-checklist.md` regenerated.
- [x] P3 `## Test Exemption`: the changed expectations of `admin-journal.test.tsx` and `admin-orders.test.tsx` are not listed. Listed.

### Round 3 — PASS (Opus, 01/01/2027)

- [x] P3 `docs/ops/backups.md`, both restore paths: a withdrawal recorded and made after the backup is forgotten by the restored database, « à vous » reads too high and nothing blocks a second one, which could take money owed to shops or readers. Fixed: one obligatory point in each path.
- [x] P3 `docs/ops/runbook.md`, top-up after a `BALANCE` stop: nothing said to record late fees and check the withdrawals first, nor that the top-up has no ledger entry. Added; step 1 now names the field « Frais », as on the screen.

## Merge of origin/develop (01/01/2027)

Brings 08-14 (money going out) and 15-14. One textual conflict, `docs/launch-checklist.md`: both blocks kept, then regenerated by the script. Every other file both sides changed holds each side's added and removed lines.

- 08-14 books nothing in the ledger and registers no `DisbursementHook`: 08-06 and 08-07 will. So « à vous », « Il manque », `ABOVE_CASH` and the uncovered days read the same whatever a disbursement's state, and nothing can be queued outside a test yet. `test/owner-entries.e2e-spec.ts` (« a payout queued, sent, refused or left unknown… ») pins it through the real job, with a hook that books what 08-06 will (`PAYOUT_QUEUED`, then settled or returned). Green at first run: no code changed.
- Locks: none shared. The job takes the gate, the disbursement and its operations; an owner's write takes `owner-money` and reads the ledger and the orders without a row lock. A hook that needs both keeps second-wave.md's order.
- 08-14 adds no ledger kind or account. The journal codes of both stories are in both lists and in both languages.
- `20270101020000_owner_entry` still sorts last. OpenAPI and client regenerated: no difference.
- On fresh `binah_s0816m_test` databases: 11 e2e files (owner entries, ledger, disbursements, journal, conventions, the migrations), 268 tests; API unit (`payments`, `admin`, `ledger`, `common/reporting`, roles, terms, legal register), 657; web (admin, messages, and the screens 15-14 touched), 361. `typecheck` and `lint` (0 errors) of api, web, openapi-client and shared, `lint:deps`, the name, token, message, native-element, API, pinned-action and launch-checklist checks: passed. Not run: the full suite, `ai-flow verify`, the browser.
- Left to later stories: money the owner adds at MMGate (the runbook says to top up on a `BALANCE` stop) has no ledger entry, so the ledger's cash then reads below MMGate's. For 08-18: a named pair of entries for the owner's own money, for example `OWNER_TOP_UP` and its return. For 08-09: the nightly check must expect this gap. After a database restore, the fees and withdrawals recorded since the backup are to be typed again; `docs/ops/backups.md` says so in both restore paths.
