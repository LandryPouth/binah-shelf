# Plan — Story 08-09

## Implementation Context

API (`apps/api`):
- migration `20270101115000_reconciliation_run` and its `.down.sql`; `schema.prisma`;
- new `src/payments/reconciliation/{reconciliation-rule,reconciliation-facts,reconciliation.service,reconciliation-job.service,money-view.service,money-view.dto}.ts` (+ specs); `payments.module.ts`, `reconciliation.module.ts` (new), `provider/payment-provider.module.ts` (new), `public/index.ts`;
- `src/ledger/ledger-reads.ts` (new, reads only): `collectionEntries`, `cashOutOf(ids)`, `shopBalances(after, take)`, `owedByShops` (the sum of the shops' balances below 0); `ledger/public`;
- new `src/admin/money.controller.ts`, `admin.module.ts`, `journal-kinds.ts`; `packages/shared/src/{audit,errors}.ts`;
- `src/common/cron-lock.ts` (`RECONCILIATION: 21`), `src/common/config/env.ts`, `.env.example` (`RECONCILIATION_FEE_MAX_BPS`, whole, 0 to 1 000, 300 by default); `src/common/errors/error-codes.ts`; `src/common/mail/{templates,deliver-later}.ts` and `messages/{fr,en}.json`; `legal-register.spec.ts` (`NO_PERSONAL_DATA`);
- tests `test/reconciliation.e2e-spec.ts`, `test/money-view.e2e-spec.ts`, `test/migrations/reconciliation-run.e2e-spec.ts`; OpenAPI regenerated.

Web (`apps/web`): `app/[locale]/(admin)/admin/money/page.tsx`, `components/admin/money/{money-view,shop-balances,compare-now}.tsx`, `lib/admin-money.ts`, `lib/{admin-nav,navigation}.ts`, `admin/page.tsx` (one sentence), `lib/client-messages.ts`, `messages/{fr,en}.json`.

Docs: `docs/deployment.md` (variable; the query of « Paiement » is now the run's list 1), `docs/ops/{runbook,alerts}.md`, `business-rules.md` A5 (one sentence).

Search anchors: `totals`, `PaymentProvider.balance`, `databaseNow`, `withCronLock`, `adminContacts`, `AdminPricingController`, `getPricingSettings`, `brief.disputes`, `currentAdminTab`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: any write but `ReconciliationRun` and the journal; a call to MMGate inside a transaction or at each page view; a stored balance used as a balance; an amount computed in the web.

Size: about 1 250 changed lines without tests (API 700, web 350, texts and docs 200).

## Cut

The first 08-09 was about 3 800 lines. Four stories, each useful alone:

| Story | What | Needs | Migration |
|---|---|---|---|
| **08-09** | the nightly comparison, the « Argent » tab (reads) | 08-04, 08-13, 08-14 | `ReconciliationRun` |
| **08-16** | MMGate's fees and the owner's withdrawals | 08-04 | `OwnerEntry` |
| **08-17** | the owner's answer to a doubtful operation; what MMGate really paid | 08-04, 08-14, 08-07 | two accounts, two kinds |
| **08-18** | orphan successes and every other correction | 08-16, 08-17, 08-10 | two kinds |

08-09, 08-16 and 08-10 can be coded at the same time; 08-17 after 08-07. 08-18 comes last.

Shared files: `schema.prisma`, `payments.module.ts`, `admin.module.ts`, journal codes, messages, `admin/page.tsx`, `openapi.json`: additions. **The tab**: the first to merge of 08-09, 08-19, 08-20, 08-16 and 08-17 adds « Argent » to `admin-nav.ts`, pointing to its own page; 08-09 makes it `/admin/money`, and its page links to the pages that exist. **« À vous »** is one function, `ownerShare(totals, owedByShops)` in `payments/owner-share.ts`: 08-09 and 08-16 each create it if it is not there; 08-17 takes `LOSSES` off.

## Model

```prisma
enum ReconciliationKind { NIGHTLY BY_HAND }
enum ReconciliationVerdict { MATCH IN_FLIGHT FEES DRIFT }

/// One comparison of our ledger with MMGate's balance (story 08-09). A record: nothing reads it as a balance.
model ReconciliationRun {
  id              String   @id @default(uuid()) @db.Uuid
  kind            ReconciliationKind
  day             DateTime @db.Date            // the day in Douala
  verdict         ReconciliationVerdict?       // null: FAILED
  failure         String?                      // UNREACHABLE | NOT_A_BALANCE | MOVING
  attempts        Int      @default(1)
  soldeXaf        BigInt?
  cashXaf         BigInt?
  paidNotBookedXaf BigInt?
  inFlightOutXaf  BigInt?
  inFlightInXaf   BigInt?
  feeMaxXaf       BigInt?
  differenceXaf   BigInt?
  gaps            Json     // { unbooked: { count, ids }, stray: …, payouts: …, old: … }
  gapCount        Int      @default(0)         // lists 1 to 3
  toldAt          DateTime?
  createdAt       DateTime
  updatedAt       DateTime
  // unique index on (day) where kind = 'NIGHTLY', declared as the other partial indexes of the schema
  @@index([createdAt])
}
```

CHECKs: `("verdict" IS NULL) = ("failure" IS NOT NULL)`; with a verdict, the seven amounts are not null and `"differenceXaf" = "soldeXaf" - ("cashXaf" - "paidNotBookedXaf")`. New table only: no lock on another one.

Kept 400 days: the night's job deletes older ones, never the last.

## Design

### One run

| Step | Transaction | Reads or writes |
|---|---|---|
| 1 | `REPEATABLE READ`, `READ ONLY` | cash, P, Fo, Fi, M, the four lists: one snapshot |
| 2 | none | `provider.balance()` |
| 3 | as 1 | cash, P, Fo, Fi again; different → step 1 |
| 4 | `READ COMMITTED` | the run's row (`INSERT … ON CONFLICT` on the night, updated only while it has no verdict), the journal line |
| 5 | none | the emails, the report; then `toldAt` |

`reconciliation-rule.ts` is pure: figures in, verdict out, in `bigint`. Nothing else decides.

The ledger refuses a *write* outside READ COMMITTED; a read-only snapshot does not touch its triggers.

« Told » is decided in step 4, from the last run that was told: same verdict, same difference (a range, « Taken after review round 2 ») and counts (for a silence, same reason and holes), under 7 days → nobody.

### At the same time

| At the same time | Result |
|---|---|
| Two instances | The cron lock; if it fails, the unique night: the second finds a verdict and stops before step 2 |
| A payment settled, a payout ended, a release, during a run | Step 3 sees it, all is read again |
| A payment MMGate has taken and we have not read yet | It is `PENDING`: in Fi, no alarm |
| The daily payouts | At 10:00: eight hours after. A comparison by hand then reads `IN_FLIGHT` |
| A comparison by hand and the night's | Two rows of two kinds. Neither locks money |
| A fee booked during a run (08-16) | Cash moved: read again |

Locks: none on money rows. « One a minute »: an advisory lock, then the time of the last `BY_HAND` row.

### List 2 in SQL

`LedgerTransaction` `COLLECTION` left join `ProviderOperation`, `PaymentIntent`, and its two entries: the cash line is the intent's amount; the other line is `ESCROW_HELD` when `orderOutcome` is `PAID`, else `SUSPENSE`, with the intent's order. `ledger` may not read the payment tables and `payments` may not query the ledger's: `ledger-reads.ts` gives the entries by pages of 1 000 origins, `reconciliation-facts.ts` compares.

## Decisions

« Assumption (owner absent, 01/01/2027) » unless said.

- **The comparison is a range, not one number.** We do not know when MMGate moves its balance: at the insertion, or at the confirmation (question for MMGate). A range is right in both cases.
- **`FEES` is a verdict of its own.** MMGate takes its fee at once; the owner books it later. Without it, every night after a sale would be an alarm, and a real one would be missed. This changes the first spec (« drift ≠ 0 beyond the operations in flight → alert »). 3 % is supposed (08-04 supposes 2 % and 1 %): set it from the real test.
- A gap in the entries is told even when the sums agree: two mistakes can cancel out.
- The fee range leaves out the days whose fee 08-16 records (joined at the merge of 01/01/2027; spec, « Fees not booked »).
- The comparison is `PROVIDER_CASH` against `SOLDE`, not the long formula of the first index.
- « 403 » for a reader or a shop, in the first spec, becomes 404 (rule D2, 10-07).
- No button to restart money, no « Relancer »: 08-19 and 08-20 own them. Here, counts only, each a link to their page once it exists.
- « Per-shop drill-down » becomes the shops' figures here, and one shop's lines in 08-18, where they are needed to correct something.
- The run keeps ids, never a name or a number.
- The second factor is 10-07's, 12 h: nothing here moves money.

### Taken while implementing (08-09, 01/01/2027; merged code wins)

- The story files in git were the 14/12 drafts; the detailed versions of the run's vault replaced them.
- `ProviderOperation` of a payout carries `disbursementId` and `amountXaf`, as 08-14 merged it: P, Fo and list 3 read those.
- `ledger-reads.ts` compares nothing: list 2 reads the entries by pages of 1 000, and list 1 and 3 ask it which origins are booked and what left the cash. `owedByShops` and `payments/owner-share.ts` are written as 08-16 writes them, to merge without a second rule.
- Before 08-16 merged, M covered every successful operation for ever; see « Taken at the merge of 08-16 ».
- The owner's own money added on MMGate cannot be recorded yet (08-18); a withdrawal can (08-16). An amount not recorded reads `DRIFT`, which is honest: the email says it may be that, « Argent » and the runbook too, and it is said again as any difference (« Taken after review round 2 »). No verdict was added for it: a surplus of the owner's and a payment we never knew look the same.
- The simulated provider: the job does nothing (`skipped`), and a run made anyway tells nobody. Its balance is 0.
- Money still moving: read again three times, a minute apart at night, 2 s apart when the owner waits.
- `SOLDE` that no whole number holds exactly, or an answer that is no balance, reads `NOT_A_BALANCE`.
- A night told: same verdict, difference (since review 2, as a range) and counts (a silence: same reason and holes) as the last told night less than 7 days before, with no fine night between (nor, since review 3, a fine comparison by hand), is not said again. With no `DRIFT` on either night (holes in the entries only), the counts alone are compared: the explained difference moves with every sale and would mean an email every night. A silent night is said after the 08:00 try, then every 7 days while no night answers; silent nights and differences do not reset one another. A silent night with holes in the entries is told with them.
- A trouble is journaled when told (actor: the system). A silent MMGate is emailed and reported (`RECONCILIATION_NO_ANSWER`), not journaled: no difference was found.
- « One a minute » by hand: an advisory lock held across the comparison, then the age of the last `BY_HAND` row. 429 `RECONCILIATION_TOO_SOON` with `details.retryAt`.
- « Opérations à vérifier » counts collections only, `REQUIRES_REVIEW` or `UNKNOWN` for over 1 h, without Orange codes nobody dialed (08-17 sets them apart). Payouts and refunds held or unknown are the other count.
- `PaymentProviderModule` holds the provider, so the desk reads it through `ReconciliationModule` without importing `PaymentsModule` (rule C3).
- The web reads the run by hand in its own words (« À cette comparaison »): the « Screens » texts say « cette nuit ».

### Taken after review round 1 (01/01/2027)

- Money under way out explains a difference for 48 h, as money under way in: a payout stuck `UNKNOWN` no longer hides a loss of its amount for ever.
- A night is « told » (`toldAt`, the journal line) once at least one email has left. None (no admin, every send failed): the next night says it again, not the next hour.
- Troubles are matched on the ids kept (100 a list) and the counts: one hole replaced by another is told at once. Past 100 in a list, a replacement beyond the kept ids is not seen.
- A refused token is its own failure, `REFUSED` (the migration's CHECK holds it: not merged yet, edited in place).
- The database's clock may be behind the job's at 08:00: the last try is the one within 5 minutes of it.
- A night comparison is old once 3 h have passed since the next one was due; the API says it (`stale`), the web does not compute dates.

### Taken at the merge of 08-16 (01/01/2027)

- A success leaves M when the day in Douala it was settled is inside a live fee, not « before the last day recorded »: 08-16 allows holes.
- Each payout or refund under way adds its own fee to M (same rate): MMGate may have taken both.
- 1 F of rounding for each live fee (orchestrator's decision), on both sides of the difference: within it the verdict is `MATCH`, and it widens the other ranges by as much. It grows with the number of fees recorded (52 F after a year of weekly entries).
- One « Argent » tab, to `/admin/money`; its page links to « Frais et retraits » (`/admin/money/entries`).

### Taken after review round 2 (01/01/2027)

- A balance read that throws anything but `ProviderUnreachable` gives a `FAILED` run, `NOT_A_BALANCE`: no fifth reason, no schema change. The error is reported as `PROVIDER_ERROR`, as the other unexpected provider errors, not as a `RECONCILIATION_` code (it would alert at every hourly try).
- A silence whose reason changes is told at once: a refused token is the owner's to fix.
- A failed night keeps the last night's verdict and the last answer before it (`answeredNight`, `silentSince`): « À traiter » says the gap and a true date. A comparison by hand made since changes neither in the API (since review 3, the web lets one with a verdict take their place).
- An old comparison by hand was already left out by the API once a night is newer (`money-view.service.ts`): a test now holds it. With no night at all, the one by hand is shown: nothing is newer.
- **« The same difference » is a range** (round 2, P2; orchestrator's decision). With a = −d − (Fo + M), the least surely missing, and b = −d + Fi, the most: a `DRIFT` is the one last told while a(tonight) ≤ a(told) ≤ b(tonight), against the last TOLD night, said again after 7 nights. A loss added since then stays unsaid only within tonight's margin. Whatever narrows the margin (fees recorded, daily included; a payout or a payment under way that ends or passes 48 h) may make the same loss be said once more, with no cap of one a recording (corrected at review 3). A surplus grows unsaid only within the margin of the night told.
- **Why not « the two ranges overlap »** (the fix the review proposed): a told night with a wide range hides a later loss far beyond tonight's margin. (a) Told with 1 256 F of fees not recorded, fees then recorded, 1 000 F more lost, margin 1 F: silent. (b) Told with 15 690 F under way in, 10 000 F more lost next night, margin 471 F: silent. (c) With the fee recorded, −2 000 and −2 001 touch, so the finding's own test could not pass. The raw difference told all three.
- Known limit: a `FEES` or `IN_FLIGHT` night with no hole ends the trouble, as before this round, so each return to `DRIFT` is emailed again: a loss near the margin, or the owner's own surplus on MMGate while money under way in comes and goes (`IN_FLIGHT` added at review 3).

### Taken after review round 3 (01/01/2027)

- A comparison by hand with a verdict `MATCH`, `IN_FLIGHT` or `FEES` and no hole, made after the last told night's email, ends that trouble, as a fine night does. It does not end a silence (unchanged: only a night's answer does).
- The known limit stays a limit: the rule is not changed, because silencing money is worse than an extra email.
- « Argent » and « À traiter » take a comparison by hand with a verdict, newer than a failed night, over what was kept: no silence line, no kept gap. A night that has its own verdict is said as before, whatever is compared by hand after it.
- The kept gap in « Argent » is one sentence under the failed night (`adminMoney.run.kept`), styled as the « stale » line.

### Taken at the merge of 08-07 (02/01/2027)

- « Paiements arrivés trop tard » counts the outcomes 08-07 refunds as `LATE_PAYMENT` (`EXPIRED`, `RELEASED`, `PAYMENT_EXPIRED`, `CANCELLED`, `NOT_FOUND`), from its own rule, and no longer `EXPIRED` and `PAYMENT_EXPIRED` alone: the reader of each is told it arrived after expiry.
- A refund's disbursement is counted as a payout's by the comparison (P, Fo, M, list 3): nothing to change; a test holds it.
- « Envois en attente d’une décision » stays the `HELD` and `UNKNOWN` disbursements. A refund with no disbursement under way (`WAITING_OWNER`, `FAILED`) is not a sending: its money shows in « Remboursements à envoyer », 08-07 alerts the owner, and 08-20 brings its actions.

### Taken after review round 4 (02/01/2027)

- The fee figure is one function, `feesXaf` (`lib/admin-money.ts`), for « Argent » and « À traiter »: −d − Fo. The money under way out is said apart: it is no fee, and a fee booked for it would stay in an append-only ledger.
- The same risk under `DRIFT`, whose figure is the whole gap and stays so: the money under way on the gap's side is named under it (out when MMGate has less, in when it has more), on the page and in the email, whose text asks to record a fee or a withdrawal. « À traiter » keeps the gap alone: it says no cause.
- Beside a failed night, `answeredNight` is now the last comparison that had a verdict before it, a night's or one by hand: a gap a later comparison by hand no longer saw is not said again, and one it saw is said with its figure and date.
- Not changed: under `FEES`, money under way in that MMGate already received would make the fee part read lower than it is; the verdict rules leave Fi out of a shortfall.

### Taken after review round 5 (02/01/2027)

- Beside a failed night, `answeredNight` and `silentSince` come from the last comparison with a verdict, without the « before the night » bound of rounds 2 and 4. With it, an answer by hand got after the silent night was lost as soon as a later comparison by hand got none: a solved gap came back, or a real one was hidden. The web is unchanged: it still takes the last comparison by hand over what is kept when that one has a verdict.
- « MMGate ne répond plus depuis … » stays true: the date is the last time MMGate answered. The sentence of « Argent » and its kept gap use the same comparison.
- Test of review 2 (`money-view.e2e-spec.ts`::keeps, beside a failed night, the last verdict and the last answer before it): it compared by hand, then expected the gap and the date of the night before, and `lastComparedAt` different from `silentSince`. Those values are now asserted before the comparison by hand, unchanged. After it, the expected values are the comparison by hand's for `answeredNight`, `silentSince` and `lastComparedAt`: MMGate answered then, so a silence dated from the earlier night would be false. Round 2's wrong sentence does not come back: « À traiter » says no silence while the last comparison by hand has a verdict.

## Screens

390 px and 1440 px, `/fr` and `/en`. Namespace `adminMoney`.

| Place | fr | en |
|---|---|---|
| Tab | Argent | Money |
| Eyebrow / title | Guichet · Argent / L’argent, ligne par ligne | Desk · Money / The money, line by line |
| Run, `MATCH` | Cette nuit, MMGate et notre grand livre disent la même chose : {amount}. | Last night, MMGate and our ledger said the same: {amount}. |
| Run, `IN_FLIGHT` | Cette nuit, {amount} d’écart, expliqués par des opérations en cours. | Last night, a gap of {amount}, explained by operations under way. |
| Run, `FEES` ({amount}: the fee part, −d − Fo, as « À traiter ») | Cette nuit, MMGate avait {amount} de moins que nous. Ce sont sans doute ses frais, pas encore enregistrés. With Fo > 0: Cette nuit, sans compter les envois en cours, MMGate avait … | Last night, MMGate had {amount} less than we do. These are probably its fees, not recorded yet. With Fo > 0: Last night, leaving aside the sendings under way, MMGate had … |
| Under a `FEES` run, Fo > 0 | Envois alors en cours, comptés à part : {amount}. MMGate les avait peut-être déjà payés : ce ne sont pas des frais. | Sendings then under way, counted apart: {amount}. MMGate may already have paid them: they are not fees. |
| Under a `DRIFT` run (kept gap too), less and Fo > 0 | Jusqu’à {amount} de cet écart peuvent venir d’envois alors en cours, que MMGate avait peut-être déjà payés : ne les comptez ni en frais ni en retrait. | Up to {amount} of this gap may come from sendings then under way, which MMGate may already have paid: do not record it as a fee or a withdrawal. |
| Under a `DRIFT` run (kept gap too), more and Fi > 0 | Jusqu’à {amount} de cet écart peuvent venir de paiements alors en cours, que MMGate avait peut-être déjà reçus. | Up to {amount} of this gap may come from payments then under way, which MMGate may already have received. |
| Run, `DRIFT`, less | Écart à comprendre : MMGate a {amount} de moins que notre grand livre. | A gap to explain: MMGate has {amount} less than our ledger. |
| Run, `DRIFT`, more | Écart à comprendre : MMGate a {amount} de plus que notre grand livre. | A gap to explain: MMGate has {amount} more than our ledger. |
| Run, `FAILED` | MMGate n’a pas répondu cette nuit. Dernière comparaison : {date}. | MMGate did not answer last night. Last comparison: {date}. |
| No run yet | Aucune comparaison pour l’instant. | No comparison yet. |
| Detail (on tap) | Chez MMGate / Dans notre grand livre / Parti, pas encore écrit / En cours, sortie / En cours, entrée / Frais possibles | At MMGate / In our ledger / Gone, not written yet / Under way, out / Under way, in / Possible fees |
| Gaps | {count} paiement(s) reçu(s) sans écriture · {count} écriture(s) sans paiement · {count} envoi(s) mal écrit(s) | {count} payment(s) received with no entry · {count} entry(ies) with no payment · {count} sending(s) written wrong |
| Button | Comparer maintenant | Compare now |
| Too soon | Une comparaison vient d’être faite. Réessayez dans une minute. | A comparison has just been made. Try again in a minute. |
| Simulated | Solde simulé : cette comparaison ne dit rien de réel. | Simulated balance: this comparison says nothing real. |
| Totals | Gardé pour des commandes / Mis de côté / Disponible pour les boutiques / Dû par des boutiques / En route vers des boutiques / Remboursements à envoyer / Nos frais de service gagnés / Frais MMGate enregistrés / Retiré / À vous | Held for orders / Set aside / Available to shops / Owed by shops / On its way to shops / Refunds to send / Our service fees earned / MMGate fees recorded / Withdrawn / Yours |
| Counts | {count} envoi(s) en attente d’une décision · {count} opération(s) à vérifier · {count} paiement(s) arrivé(s) trop tard ce mois-ci | {count} sending(s) waiting for a decision · {count} operation(s) to check · {count} payment(s) arrived too late this month |
| Shops | Par boutique / Gardé / Disponible / En route / Doit {amount} / Voir la suite / Aucune boutique n’a encore d’argent ici. | By shop / Held / Available / On its way / Owes {amount} / See more / No shop has money here yet. |
| « À traiter » | L’argent de MMGate et le grand livre ne disent pas la même chose : {amount} d’écart. · Frais MMGate à enregistrer : environ {amount}. · MMGate ne répond plus depuis le {date}. | MMGate’s money and the ledger do not say the same: a gap of {amount}. · MMGate fees to record: about {amount}. · MMGate has not answered since {date}. |
| Email, subject | Argent : un écart de {amount} à comprendre | Money: a gap of {amount} to explain |
| Email, body ({cash}: the ledger's cash, as the page; P named when > 0) | Chez MMGate : {solde}. Dans le grand livre : {cash}, dont {paid} déjà partis, pas encore écrits. {gaps} Rien n’a été changé. Ouvrez « Argent » dans le guichet. | At MMGate: {solde}. In the ledger: {cash}, of which {paid} already gone, not written yet. {gaps} Nothing was changed. Open « Money » in the desk. |
| Email of a `DRIFT`, less and Fo > 0 | Jusqu’à {amount} de cet écart peuvent venir d’envois en cours, que MMGate a peut-être déjà payés : ne les comptez ni en frais ni en retrait. | Up to {amount} of this gap may come from sendings under way, which MMGate may already have paid: do not record it as a fee or a withdrawal. |
| Email of a `DRIFT`, more and Fi > 0 | Jusqu’à {amount} de cet écart peuvent venir de paiements en cours, que MMGate a peut-être déjà reçus. | Up to {amount} of this gap may come from payments under way, which MMGate may already have received. |
| Email, gaps only / no answer | Argent : des écritures à comprendre / Argent : MMGate n’a pas répondu cette nuit | Money: entries to explain / Money: MMGate did not answer last night |
| Journal `RECONCILIATION_DRIFT` | Écart trouvé entre MMGate et le grand livre | Gap found between MMGate and the ledger |

Plural forms from the catalogue. Loading, error and refused states as « Réglages » (08-12).

## Security Questions (for the STRICT review)

- Is there a case where money is missing and the verdict is not `DRIFT`? (Known: a loss below Fo + M on a night with money in flight. It shows the next night, once nothing is in flight.)
- Can a run change money, hold a lock on it, or block a payment?
- Can a number, a name or the token reach a run, an email, a log or a report?
- Can another role read a total?

## Test Plan

- Unit: the verdict on R1 to R10, each bound and 1 F beyond, sums above 2^31.
- e2e: 1 to 13, MMGate's answers by a spied provider; the ledger through `post`, wrong entries in plain SQL; a hook between the two snapshots for 6; one transaction held open for 11.
- Migration: the CHECKs in plain SQL, the unique night, the rollback and a second apply.
- Break on purpose, and see a test fail: Fo left out; P left out; Fi used on the negative side; the bounds strict instead of large; `FEES` without its limit; list 2 reading the operation only; the second snapshot skipped; « told » without the last difference.
- Web: each verdict, each empty state. Browser (`cdt`): 390/1440, fr/en, with runs written by SQL.

## Cross-review (01/01/2027)

- 08-17 now needs 08-07 (the `Refund` row): the table of needs follows.
- Amounts R1 to R10 worked out again by hand: right.

## Acceptance Traceability

1. `apps/api/test/reconciliation.e2e-spec.ts`::keeps one MATCH run and tells nobody (AC 1); R1: `apps/api/src/payments/reconciliation/reconciliation-rule.spec.ts`
2. `apps/api/test/reconciliation.e2e-spec.ts`::tells each admin once: email, report, journal (AC 2); ::says it again after seven nights, and at once when it comes back (AC 2); « À traiter »: `apps/web/__tests__/admin-money.test.tsx`::says a gap and links to « Argent »
3. `apps/api/src/payments/reconciliation/reconciliation-rule.spec.ts` (R3 to R10); `apps/api/test/reconciliation.e2e-spec.ts`::reads a balance with decimals rounded down (AC 3); ::fees only, up to the limit; ::one franc past the limit; ::allows money under way out (AC 3); ::allows money under way in, for 48 hours and no more (AC 3)
4. `apps/api/test/reconciliation.e2e-spec.ts`::is one for two instances at 02:00, MMGate asked once, one email (AC 4)
5. `apps/api/test/reconciliation.e2e-spec.ts`::tries again each hour on the same row (AC 5); ::tells once that MMGate stayed silent until 08:00 (AC 5); ::is set for 02:00 to 08:00 in Douala
6. `apps/api/test/reconciliation.e2e-spec.ts`::reads everything again when a payment settles between the two reads (AC 6); ::gives up after three new reads
7. `apps/api/test/reconciliation.e2e-spec.ts`::lists a payment received with no entry, and tells it with no difference (AC 7)
8. `apps/api/test/reconciliation.e2e-spec.ts`::lists an entry with … (AC 8), five cases
9. `apps/api/test/reconciliation.e2e-spec.ts`::lists an ended payout whose cash out is not what MMGate paid, and no other (AC 9)
10. `apps/api/test/reconciliation.e2e-spec.ts`::changes no money, operation nor order (AC 10); `apps/api/src/payments/payments-writes.spec.ts`::only payments writes ReconciliationRun
11. `apps/api/test/money-view.e2e-spec.ts`::compares once a minute for everyone, by hand (AC 11)
12. `apps/api/test/money-view.e2e-spec.ts`::shows the ledger’s totals (AC 12); ::pages the shops 50 at a time
13. `apps/api/test/money-view.e2e-spec.ts`::who may (AC 13), the three routes
14. `apps/web/__tests__/admin-money.test.tsx`::« Argent » (each verdict, empty states, fr and en). In a browser on 02/01/2027: 390 px and 1440 px, fr and en, no horizontal overflow; against the board Admin-guichet, what tasks.md says under « AC 14, as checked ».
15. `apps/api/test/reconciliation.e2e-spec.ts`::names no phone number, person nor token (AC 15)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert. The table stays and nobody reads it; its `.down.sql` drops it, under one `DO` block. No money depends on it. To stop the night's run alone: no switch; it only reads.

## Review findings

### Round 1 — FAIL (independent, Sonnet 5.6 high, 01/01/2027)

Fixed together with the merge of 08-16 (`cbcb063d`).

- [x] P1 `payments/reconciliation/reconciliation-facts.ts:57-58` — the margin M covers every success for ever: after 100 orders, 40 000 F missing reads `FEES` — fix: leave out of M each success whose settled Douala day is inside a live fee (`OwnerEntry` `kind='FEE'`, not a reversal, not reversed; day between `periodFrom` and `periodTo`). Not « after the last covered day »: 08-16 allows holes. Update the spec sentence. Fixed. Tests: `reconciliation.e2e-spec.ts`::leaves out a success whose day has its fee recorded; ::takes the day of an undone fee back; ::keeps a day in a hole between two recorded fees; ::never reads a franc of rounding; `reconciliation-rule.spec.ts`::a franc of rounding a recorded fee.
- [x] P2 same lines, `reconciliation-rule.ts:44-45` — no fee margin for a payout in flight: false `DRIFT` — fix: add ceil(bps × amount) of each in-flight `DISBURSE` to M, spec too. Fixed. Test: `reconciliation.e2e-spec.ts`::allows the fee of a payout under way.
- [x] P2 `reconciliation.service.ts:238-246` — journal shows raw keys — fix: `journal.fields.*` and `values.verdict.*` in fr and en, web test. Test: `admin-journal.test.tsx`::the money comparison's line reads in words.
- [x] P3 a stale run reads « Cette nuit », and « À traiter » stays silent when the job has stopped (`money-view.service.ts:29`, `admin-money.ts` `deskMoney`). Fixed: `stale` from the API, « Argent » and « À traiter » say it. Tests: `admin-money.test.tsx`::never says « Cette nuit » of a night comparison older than the last one due; ::says a job that stopped; `money-view.e2e-spec.ts`::compares once a minute (`stale`).
- [x] P3 `reconciliation.service.ts:172-175` — admins not found or every send failed: not retried, yet `toldAt` is set (7 days of silence). Fixed: `toldAt` and the journal line only once an email left. Test: `reconciliation.e2e-spec.ts`::keeps nothing as told when no email leaves.
- [x] P3 `:150` — the DB hour slightly behind at 08:00 loses the « no answer » alert. Fixed: 5 minutes of slack. Test: ::tells the silent night when the database’s clock is a little behind.
- [x] P3 `MOVING`, `NOT_A_BALANCE` and a refused token all say « MMGate n'a pas répondu ». Fixed: each says its own (page, « À traiter », email, runbook), `REFUSED` added. Tests: ::says a refused token apart; `admin-money.test.tsx`::says why a night has no verdict; ::says a refused access / no balance given / money that never stops moving.
- [x] P3 a payout stuck `UNKNOWN` lets a loss up to its amount read `IN_FLIGHT` without an email — fix: an age cap, plan corrected. Fixed: 48 h. Test: ::stops explaining a difference with a payout under way for 48 hours.
- [x] P3 troubles matched on counts, not ids: one replaced by another is not told for 7 days. Fixed: counts and ids. Tests: ::tells at once when one hole is replaced by another; `reconciliation-rule.spec.ts`::one hole replaced by another is a new trouble.
- [x] P3 `:163` the row update lacks `verdict: null`. Fixed. Test: ::never writes over a verdict another try stored meanwhile.
- [x] P3 plan lists files that were not changed; test removed in `admin-ideas.test.tsx` to restore or explain. Fixed: the list matches the files. No test was removed: against both `bb909790` and develop after 08-16, `admin-ideas.test.tsx` changes only one test's title and expected tabs; all its tests run.

Merge list for 08-16:

1. `ledger-reads.ts`: this story's file, its one `owedByShops`, plus 08-16's `firstCollectionAt`; `ledger/public/index.ts` exports each once. `owner-share.ts` is identical.
2. Both sides in `schema.prisma`, `admin.module.ts`, `payments/public/index.ts`, `payments-writes.spec.ts`, `client-messages.ts`, `business-rules.md` A5, `admin-ideas.test.tsx`, `admin-journal.test.tsx`; this story's own plan and tasks.
3. `admin-nav.ts`: one `money` tab, to `routes.adminMoney`; a link from `/admin/money` to `/admin/money/entries` (otherwise unreachable); check `admin-nav.test.tsx`.
4. Migration `20270101010000` renamed after every merged one (folder, rollback, `_prisma_migrations` name, header, test).
5. `moneyDrift` mail (fr, en) and the runbook's `DRIFT` and `FEES` rows: a withdrawal can now be recorded.
6. `openapi.json` and `schema.ts` regenerated.
7. Tests: covered day leaves M; undone fee comes back; hole day stays; payout in flight with its fee. `wipe()` of `reconciliation.e2e-spec.ts` handles `OwnerEntry`.
8. Rounding: fees are recorded in whole francs and `SOLDE` may have decimals — tolerate 1 F per live fee entry, so a residue never reads `DRIFT` (orchestrator's decision).

### Round 2 — FAIL (independent, Opus 5.6, 01/01/2027; no real loss passes the verdict, round 1 all fixed)

- [x] P2 `reconciliation-rule.ts:56-61` — one unchanged loss emails the owner almost every night with sales (15 emails in 21 nights), because the raw difference moves with the fees not recorded yet; a second loss drowns in it — fix: against the last TOLD night (never the last night), the same trouble while `a_now ≤ a_told ≤ b_now`, with a = −d − (Fo + M) and b = −d + Fi; said again after 7 nights. The fix first written here, two overlapping ranges, was refused: it hides new losses (Decisions, « Taken after review round 2 »). Fixed. With a sale a day and fees recorded weekly, one loss is told on nights 0, 4, 11 and 18 of 21. Tests: `reconciliation-rule.spec.ts`::the same unexplained difference as the last told night (both bounds, the three refused cases, a slow growth, a surplus); `reconciliation.e2e-spec.ts`::with a sale a day and fees recorded weekly; ::says a new loss at once after the fees were recorded; ::though money was under way in when last told; ::says 1 F more once the fee is recorded; ::says a loss that shrank below what was surely missing; ::says a surplus of the owner’s once.
- [x] P3 `reconciliation.service.ts:100` — a `balance()` error other than unreachable writes no row, so no 08:00 email and nothing in « À traiter » if no night ever succeeded — fix: store it as a failure. Fixed. Test: `reconciliation.e2e-spec.ts`::stores a balance read that throws anything else as a failed night, said at 08:00.
- [x] P3 `deskMoney` — a known `DRIFT` leaves « À traiter » when the next night is `FAILED` — fix: show the last verdict too. Fixed (`answeredNight`). Tests: `admin-money.test.tsx`::keeps saying the last night’s gap while MMGate is silent; `money-view.e2e-spec.ts`::keeps, beside a failed night, the last verdict and the last answer before it.
- [x] P3 `reconciliation.service.ts:197` — a change of failure reason (`UNREACHABLE` then `REFUSED`) is not told for 7 days — fix: told at once. Fixed. Test: `reconciliation.e2e-spec.ts`::says a silence at once when its reason changes.
- [x] P3 `money-view.tsx:94` — an old comparison by hand always shows — fix: only when newer than the night. Already so: the API sends `byHand` only when newer than the night; no code change, a test holds it. Test: `money-view.e2e-spec.ts`::compares once a minute (`byHand` null after a newer night).
- [x] P3 « MMGate ne répond plus depuis … » uses a later comparison by hand — fix: a date that is true for the failed night. Fixed (`silentSince`). Tests: the two of the `deskMoney` line.
- [x] P3 four mutations survive `reconciliation.e2e-spec.ts` (`reconciliation-facts.ts:68`; `reconciliation.service.ts:187`, `:193`, `:197`) — fix: one test each. Fixed. Tests in `reconciliation.e2e-spec.ts`, each seen failing on its mutation: ::adds no fee for a payout under way past 48 hours (`facts:68`); ::does not say a difference again because a silent night came between (`:187`); ::says a silence again once MMGate has answered in between (`:193`); ::tells a silent night’s holes again only when they change (`:197`).
- [x] P3 `schema.prisma:2565` comment omits `REFUSED`. Fixed (a comment: no migration change).
- [x] P3 `fr.json` `brief.moneySilent`, `brief.moneyStopped` — « depuis le … ». Fixed, the five phrases. Test: `admin-money.test.tsx`::says … and links to « Argent » (each ends « depuis le »).

### Round 3 — PASS (silent losses, repeated mails, surfaces)

Independent, a fresh Opus, 01/01/2027. Six P3, all settled.

- [x] P3-1 `reconciliation.service.ts:199` — a comparison by hand that matches did not end the trouble: told, then `MATCH` by hand, then the same loss again was silent for 7 nights — fix: a `BY_HAND` run `MATCH`, `IN_FLIGHT` or `FEES` with no hole, made after the last `toldAt`, counts as fine. Fixed. Tests in `reconciliation.e2e-spec.ts`: ::lets a comparison by hand that adds up end the trouble (seen failing first); ::keeps the trouble when no comparison by hand since it was told adds up.
- [x] P3-2 the known limit also exists with `IN_FLIGHT` (the owner's surplus, 4 emails in 7 nights) and was not written — fix: written in spec, here and the runbook; the rule is unchanged.
- [x] P3-3 « said once more, at most once a recording » was incomplete: any narrowing of the margin repeats the email — fix: wording corrected in spec, here and the runbook.
- [x] P3-4 `money-view.tsx` « Argent » ignored `answeredNight` — fix: the kept gap and its date under the failed night, fr and en. Fixed. Tests: `admin-money.test.tsx`::keeps the last night’s gap, dated, under a failed night; ::keeps no gap under a failed night when ….
- [x] P3-5 `admin-money.ts` « À traiter » ignored a newer comparison by hand — fix: with a verdict, no silence line, and its verdict replaces the kept one. Fixed, spec and runbook aligned. Tests: ::takes a comparison by hand since the silence …; ::keeps the gap and the silence when the comparison by hand got no answer either.
- [x] P3-6 no test held `verdict in [MATCH, IN_FLIGHT, FEES]` — fix: ::says a loss again after a night that reads FEES; ::says a surplus of the owner’s again after a night that reads IN_FLIGHT. Each seen failing without its value.

### Round 4 — FAIL (Opus, after the merge of develop)

- [x] P2 `money-view.tsx` `Run`, case `FEES` — `run.fees` shows `-difference`, which holds the money under way out (Fo): the owner could record a payout as fees. « À traiter » says the fee part only — fix: one helper for both screens, the fee part (−d − Fo) and the money under way apart; check the other verdicts' sentences and figures, money under way in too. Fixed (`feesXaf`, `underWay` in `lib/admin-money.ts`). The other verdicts: `MATCH` and `IN_FLIGHT` put no figure down to a cause; `DRIFT` (the kept gap and the email too) now names the money under way it may hold. Tests seen failing first: `admin-money.test.tsx`::never calls money under way out fees; ::names the money under way a gap may hold; ::of the kept gap too; ::names no money under way of the other side.
- [x] P3-1 `money-view.service.ts` `view()`, `deskMoney` — night `DRIFT`, then a comparison by hand `MATCH`, then a silent night: the solved gap is said again — fix: no kept gap when a later comparison by hand has a verdict. Fixed in the API: `answeredNight` is the last comparison with a verdict before the silence. Test seen failing first: `money-view.e2e-spec.ts`::keeps, beside a failed night, a comparison by hand made since the last answered night.
- [x] P3-2 `## Human to-do` lacks the Sentry rule « MMGate et le grand livre » — fix: add it (before: deploy). Added; `docs/launch-checklist.md` written again.
- [x] P3-3 `reconciliation.service.ts` `mailOf` — « Dans le grand livre » prints cash − P, the page and the journal print cash — fix: the same figure, and the part already gone named. Fixed, in `moneyDrift` and `moneyGaps`. Tests seen failing first: `reconciliation.e2e-spec.ts`::writes the ledger’s cash as « Argent » does; ::names a payment under way a surplus may hold.
- [x] P3-4 `plan.md`, traceability 14 « not compared with the board » contradicts `tasks.md`. Fixed: line 14 points to `tasks.md`.

### Round 5 — PASS (Opus, check of round 4's fixes)

- [x] P3 `money-view.service.ts` `view()` — `byHand` is the last comparison by hand, with or without a verdict, and `answeredNight` looked only before the silent night: an answer by hand made after it was lost once a later one got none (a solved gap said again, or a real one hidden) — fix: beside a failed night, `answeredNight` and `silentSince` come from the last comparison with a verdict, without that bound. Fixed. Tests seen failing first: `money-view.e2e-spec.ts`::keeps, beside a failed night, the last answer by hand when a later comparison gets none (a gap it no longer saw; a gap it saw), and ::keeps, beside a failed night, the last verdict and the last answer before it (Decisions, « Taken after review round 5 »).
- Accepted note: a loss below the margin, or a sending under way for more than 48 h, can still read as « sans doute ses frais ».
- Accepted note: when the night is `DRIFT` and a later comparison by hand is `MATCH`, « À traiter » keeps the gap until the next night.
