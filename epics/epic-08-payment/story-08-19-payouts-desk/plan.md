# Plan — Story 08-19

## Implementation Context

Files, API (`apps/api`): new `src/payments/payouts/payout-desk.service.ts`, `payout-desk.dto.ts`; new `src/admin/{payouts,money-out}.controller.ts`, `admin.module.ts`; `src/payments/payments.module.ts`, `public/index.ts`; `src/admin/journal-kinds.ts`, `packages/shared/src/audit.ts`; `src/common/errors/error-codes.ts`, `packages/shared/src/errors.ts` (`STOP_CHANGED`, `PAYOUT_NOT_PAYABLE`, `PAYOUT_NOT_HELD`, `PAYOUT_NOT_CANCELLABLE`); `test/roles-coverage.spec.ts`; `docs/ops/runbook.md`; `test/payouts-desk.e2e-spec.ts`; OpenAPI regenerated.

Web (`apps/web`): `app/[locale]/(admin)/admin/money/payouts/page.tsx`, `components/admin/money/{gate-band,payout-list,payout-actions,held-reason}.tsx` (the reasons' texts, shared with 08-20), `lib/admin-nav.ts` (rule of the tab, ORDER.md: the first to merge of 08-09, 08-16, 08-17, 08-19 and 08-20 adds « Argent », pointing to its own page; 08-09 makes it `/admin/money` and links the pages), `/admin`'s « À traiter », `messages/{fr,en}.json`.

No migration: `numberClearedAt` exists since 08-06.

Search anchors: `Disbursements.resume`, `restart`, `gate()`, `payableNumberNow`, `OWN_SHOP`, `AlertOverlay`, `payout-numbers.controller.ts` (the same shape of page and refusals).

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a status written without 08-14's door; a lock on the payout before the disbursement; a button on an unknown payout; restarting without the shown `stopId`.

## Design

Each action is one transaction, **the disbursement's door first**, as 08-04's plan for `resume` and `cancel`:

- **Relancer**: read the payout without a lock (shop, disbursement) → `OWN_SHOP`? → `resume(tx, disbursementId)` → the payout `FOR UPDATE`, still `HELD` with that disbursement → `payableNumberNow` is its number, else throw, and `resume` is rolled back with the rest → `QUEUED`, `reason` null → journal `PAYOUT_RETRIED`.
- **Annuler**: `cancel(tx, disbursementId)`, which calls 08-06's hook (`failed`, `CANCELLED`): payout, ledger and `PAYOUT_FAILED` are written there → journal `PAYOUT_CANCELLED` with the reason and the owner.
- **Le numéro est bon**: the payout `FOR UPDATE`; it is `FAILED` / `BAD_NUMBER`, the shop's latest, `numberClearedAt` null → written → journal `PAYOUT_NUMBER_CLEARED`.
- **Restart**: `Disbursements.restart(adminId, reason, stopId)`, its own transaction and journal line (08-14). `false` (already open) → 200 with the current state.

08-14's refusals become 409s: `NOT_HELD` → `PAYOUT_NOT_HELD`, `NOT_CANCELLABLE` → `PAYOUT_NOT_CANCELLABLE`, `STOP_CHANGED` → the same. Any other is a 500, reported.

### At the same time

| Meets | Result |
|---|---|
| The same action twice | The disbursement's row: the second waits, then 409. The page reloads |
| The job's T1 | The same row: sent, or cancelled; never both |
| A late « paid » (08-14's status read) | It holds the disbursement: the action waits, then 409 |
| A suspension just after the check | The payout is `QUEUED`; `maySend` says no at the send; `HELD` again |
| The batch (08-06) | It never touches an unfinished payout |
| A crash | One commit for each action |

## Decisions

« Assumption (owner absent, 01/01/2027) ».

- **« Relancer » works on a held payout only.** The old 08-06 also had it on a failed one. Its money is already back with the shop and the next payout pays it: a second door to the same money is where a double payout would come from.
- **« Annuler » is new.** Without it, a payout held for a changed number would keep the shop's money in the air for ever, and block its next ones.
- **Strangers get 404**, not the old spec's 403: rule D2 of the guichet.
- **No amount and no number can be typed here.**
- **One sentence in « À traiter »**, as the other guichet queues.

Taken while implementing (01/01/2027):

- The story folder was already in `develop`, identical to the prepared plan: nothing copied.
- **The « Argent » tab exists** (08-16, pointing to « Frais et retraits »): not added again. Every `/admin/money/…` page now reads under it, and « Frais et retraits » links « Versements aux boutiques ». 08-09's `/admin/money` must link this page too.
- **Modules.** `AdminModule` must not import `PaymentsModule` (every controller reached from it is the desk's, `roles-coverage`). The doors, their hooks and the `MONEY_OUT` switch moved to `DisbursementDoorsModule`, the desk's service to `PayoutDeskModule`, both without a controller; `PaymentsModule` imports the first, so the hooks are shared. `PaymentProviderModule` is 08-09's file, copied as it is. `payments.boot.spec.ts` takes 08-09's change; `money-out.config.spec.ts` reads the switch from the doors' module.
- Two codes the plan did not list: `PAYOUT_NOT_FOUND` (404) and `PAYOUT_NUMBER_NOT_REFUSED` (409, « Le numéro est bon » on anything but the shop's latest refused number).
- `GET /v1/admin/money-out` also sends `dailyMaxXaf`. The `DAILY_LIMIT` sentence says the limit set (« La limite d’envoi en 24 h (…) est atteinte ») instead of « 1 000 000 F sont partis en 24 h »: the variable can be lower, and the stop comes before the limit is passed.
- The dialogs of « Relancer » and « Annuler » say what is still unpaid, not the payout's whole amount.
- A payout given up reads « Annulé », not « Refusé ».
- Texts the plan did not have: the calls to MMGate under a row and their states, the restart dialog with `MONEY_OUT` off or nothing waiting, the empty « Tous » list, the refused-read and failure sentences. The dialogs' second button is « Retour », since « Annuler » is the action.
- Review 1: a row also carries `notPayable` (held, no « Relancer »; or refused by the operator and the shop cannot be paid on any number now) and `waiting` (queued, nothing leaves now), both computed by the API from the sender's `payableNumberNow`. The done toast of « Relancer » reads `waiting` from the row the action answers. No sentence of a decision names a day or an hour for the next payout: the batch passes every 10 min from 10:00 to 11:50. A refused row promises no next payout at all.
- The API computes each row's buttons; the list also sends `attentionCount`, what « À traiter » counts: held, unknown, and a refused number still blocking (an unknown one offers no button here, 08-17 answers it).

Review 2 (02/01/2027):

- **« Relancer » is refused, not only warned about, while what is left does not fit in the 24 h.** A resumed payout that does not fit makes the next run stop the gate for everyone, refunds included: no sentence in a dialog makes that a good click, and refusing is one read of `roomXaf`, the figure the batch and the refunds already use. The row says from when it fits; « Annuler » stays.
- One rule for `ABOVE_DAILY_LIMIT` too: refused while **what is left** is above the daily maximum. The next part is never above what is left, and a remainder above the maximum would stop the gate at a later part even when the next one fits.
- The room is read without the gate's lock, as the batch and the refunds read it: something queued in the same instant can still take it, and the job then stops as before. No money is at risk, and `resume` never locks the gate (08-14's doors).
- `laterStop` is for `RESTORE` only, the finding's case. It is read after the gate, so a stop committing in between is named but not covered by `stopId`: the restart is refused.
- The merge of develop (08-07) keeps one registry of hooks and one set of doors, in `DisbursementDoorsModule`; an e2e counts the instances.

Review 3 (02/01/2027):

- `laterStop` names the latest cause journaled **since the last restart**, and compares no date: the restore's step keeps an older `stoppedAt`. Chosen over a new date and a journal line written by hand in that step: the step is unchanged.
- The order in which a resumed payout and an older waiting refund leave is not decided here: one rule for the batch and for « Relancer », in 08-20.

## Screens

| Where | fr | en |
|---|---|---|
| Title | Versements aux boutiques | Payouts to shops |
| Band, open | L’argent sort normalement. | Money is going out normally. |
| Band, off | Les sorties d’argent sont désactivées. Rien ne part. | Money going out is switched off. Nothing leaves. |
| Band, stopped | Sorties d’argent arrêtées depuis le {date} à {time}. {count} envois attendent, versements et remboursements compris, {amount} en tout. | Money going out stopped since {date} at {time}. {count} transfers are waiting, payouts and refunds together, {amount} in all. |
| Cause `CEILING` | Le plafond de notre compte MMGate est atteint. Relevez-le, puis relancez. | Our MMGate account’s ceiling is reached. Raise it, then restart. |
| `BALANCE` | Il n’y a plus assez d’argent sur le compte MMGate. Approvisionnez-le, puis relancez. | There is not enough money on the MMGate account. Top it up, then restart. |
| `DAILY_LIMIT` | La limite d’envoi en 24 h ({limit}) est atteinte. Vérifiez les envois chez MMGate, puis relancez. | The limit for 24 hours ({limit}) is reached. Check the transfers at MMGate, then restart. |
| `DAILY_LIMIT`, no room yet | Avant le {at}, l’arrêt reviendra aussitôt. | Before {at}, it will stop again at once. |
| `AUTH`, `IDENTIFICATION` | MMGate refuse notre accès. Vérifiez notre compte et sa clé avant de relancer. | MMGate refuses our access. Check our account and its key before restarting. |
| `RESTORE` (written by hand, backups.md step 3) | La base a été restaurée depuis une sauvegarde : elle peut renvoyer de l’argent déjà parti. Ne relancez pas avant d’avoir comparé avec elle chaque envoi parti chez MMGate depuis la sauvegarde (étape 7 de la restauration). | The database was restored from a backup: it could send again money that has already left. Do not restart before checking against it every transfer that went to MMGate since the backup (step 7 of the restore). |
| Stopped, no date: the gate's line is missing (no button) | L’état des sorties d’argent est introuvable dans la base : rien ne part, et cette page ne peut pas relancer. Suivez le guide d’exploitation, « L’argent ne sort plus » (MONEY_OUT_STOPPED_GATE_MISSING). | The record of money going out is missing from the database: nothing leaves, and this page cannot restart it. Follow the runbook, “L’argent ne sort plus” (MONEY_OUT_STOPPED_GATE_MISSING). |
| `UNKNOWN_ANSWER`, any other cause | Un versement ou un remboursement n’a pas eu de réponse sûre. Vérifiez-le chez MMGate avant de relancer. ({code}) | A payout or a refund got no certain answer. Check it at MMGate before restarting. ({code}) |
| `MISMATCH` | Pour un versement ou un remboursement, MMGate a répondu avec un autre montant ou un autre numéro que celui demandé. Vérifiez-le chez MMGate avant de relancer. | For a payout or a refund, MMGate answered with another amount or another number than the one asked. Check it at MMGate before restarting. |
| `RESTORE`, a later cause (then its sentence) | Une autre alerte s’est ajoutée le {date} à {time}, à régler aussi : | Another alert came in on {date} at {time}, to be dealt with too: |
| Button | Relancer les sorties | Restart money going out |
| Dialog | Relancer les sorties d’argent ? Les {count} versements et remboursements en attente partiront, dans la limite des 24 h. | Restart money going out? The {count} waiting payouts and refunds will leave, within the 24-hour limit. |
| Reason | Votre raison (10 à 300 caractères) | Your reason (10 to 300 characters) |
| `STOP_CHANGED` | Une nouvelle alerte est arrivée depuis. Lisez-la avant de relancer. | A new alert came in since. Read it before restarting. |
| Done | Les sorties d’argent ont repris. | Money is going out again. |
| Done, `MONEY_OUT` off | L’arrêt est levé. Les sorties d’argent restent désactivées : rien ne part. | The stop is lifted. Money going out is still switched off: nothing leaves. |
| Tabs | À décider / Tous | To decide / All |
| Empty | Aucun versement n’attend de décision. | No payout is waiting for a decision. |
| States | En route / En attente / Sans réponse sûre / Versé / Refusé | On its way / Held / No certain answer / Paid / Refused |
| State of a queued payout, gate stopped or `MONEY_OUT` off | Attend de partir | Waiting to leave |
| Part | {paid} sur {amount} déjà envoyés | {paid} of {amount} already sent |
| Why: `ORIGIN_REFUSED` | La boutique ne pouvait pas être payée sur ce numéro au moment de l’envoi. | The shop could not be paid to this number when the transfer was due to leave. |
| `ABOVE_DAILY_LIMIT` | L’envoi dépasse la limite de 24 h à lui seul. | This transfer alone is above the 24-hour limit. |
| `IDENTIFICATION`, `INVALID_REQUEST` | MMGate refuse notre demande. Vérifiez notre compte avant de relancer. | MMGate refuses our request. Check our account before trying again. |
| `TRIES_EXHAUSTED` | Trop de refus en 24 h. Attendez, ou relancez. | Too many refusals in 24 hours. Wait, or try again. |
| `NOT_SENT` | Tout ou partie de la somme n’est pas partie après un doute. Vérifiez chez MMGate, puis relancez. | All or part of the amount did not leave after a doubt. Check at MMGate, then try again. |
| `TRIES_EXHAUSTED`, `NOT_SENT` with no « Relancer » | Trop de refus en 24 h. / Tout ou partie de la somme n’est pas partie après un doute. Vérifiez chez MMGate. | Too many refusals in 24 hours. / All or part of the amount did not leave after a doubt. Check at MMGate. |
| `UNKNOWN` | Personne ne sait si cet argent est parti. Il ne sera jamais renvoyé sans votre réponse. | Nobody knows whether this money left. It will never be sent again without your answer. |
| `BAD_NUMBER` | L’opérateur a refusé le {number}. La boutique est prévenue. | The operator refused {number}. The shop has been told. |
| `REFUSED` | L’opérateur a refusé. La part non envoyée est revenue dans le solde de la boutique. | The operator refused. What had not been sent is back in the shop’s balance. |
| `REFUSED`, the shop cannot be paid now | L’opérateur a refusé. La part non envoyée est revenue dans le solde de la boutique, qui ne peut pas être payée pour le moment. | The operator refused. What had not been sent is back in the shop’s balance, and the shop cannot be paid at the moment. |
| `CANCELLED` | Annulé. La part non envoyée est revenue à la boutique. | Cancelled. What had not been sent is back with the shop. |
| Held, the shop cannot be paid now (no « Relancer ») | « Relancer » n’est pas proposé : la boutique ne peut pas être payée sur ce numéro pour le moment. | “Send again” is not offered: the shop cannot be paid to this number at the moment. |
| Held, what is left above the 24 h limit (no « Relancer ») | « Relancer » n’est pas proposé : ce qui reste à envoyer dépasse à lui seul la limite de 24 h. Annulez ce versement : l’argent revient à la boutique et repartira en plusieurs versements. | “Send again” is not offered: what is left to send is above the 24-hour limit on its own. Cancel this payout: the money goes back to the shop and will leave in several payouts. |
| Held, no room in the 24 h (no « Relancer ») | « Relancer » n’est pas proposé : la limite d’envoi en 24 h n’a pas assez de place. Si rien d’autre ne part d’ici là, elle se libère à partir du {at}. « Annuler » rend à la boutique ce qui n’est pas parti. | “Send again” is not offered: the 24-hour limit has not enough room. If nothing else leaves before then, it frees up from {at}. “Cancel” gives the shop back what has not left. |
| Held, the waiting transfers take the room | « Relancer » n’est pas proposé : la limite d’envoi en 24 h est prise par les envois en attente. | “Send again” is not offered: the waiting transfers take up the 24-hour limit. |
| `PAYOUT_ABOVE_DAILY_LIMIT` | Ce qui reste à envoyer dépasse la limite de 24 h : ce versement ne peut pas repartir. Annulez-le : l’argent revient à la boutique et repartira en plusieurs versements. | What is left to send is above the 24-hour limit: this payout cannot be sent again. Cancel it: the money goes back to the shop and will leave in several payouts. |
| `PAYOUT_NO_ROOM` | La limite d’envoi en 24 h n’a pas assez de place : relancé maintenant, ce versement arrêterait toutes les sorties d’argent. Réessayez plus tard. | The 24-hour limit has not enough room: sent again now, this payout would stop all money going out. Try again later. |
| Buttons | Relancer / Annuler / Le numéro est bon | Send again / Cancel / The number is good |
| Dialog, send again | Renvoyer {amount} à {shop}, sur le {number} ? | Send {amount} again to {shop}, to {number}? |
| Done, sent again while nothing leaves | Versement relancé : il attend, rien ne part pour le moment. | Payout queued again: it waits, nothing leaves for now. |
| Dialog, cancel | Annuler ce versement ? {amount} reviennent à {shop} et peuvent repartir dès le prochain envoi, peut-être dans les minutes qui suivent. Pour l’empêcher, bloquez d’abord son numéro ou suspendez d’abord la boutique. | Cancel this payout? {amount} goes back to {shop} and can leave again with the next payout, maybe within minutes. To prevent it, first block its number or suspend the shop. |
| Dialog, number | {shop} pourra être payée sur le {number} dès le prochain envoi, peut-être dans les minutes qui suivent. | {shop} can be paid to {number} from the next payout, maybe within minutes. |
| `PAYOUT_NOT_PAYABLE` | Cette boutique ne peut pas être payée sur ce numéro. Annulez le versement, ou réglez la cause d’abord. | This shop cannot be paid to this number. Cancel the payout, or settle the cause first. |
| `PAYOUT_NOT_HELD`, `PAYOUT_NOT_CANCELLABLE` | Ce versement a changé entre-temps : la page se met à jour. | This payout has changed meanwhile: the page is updating. |
| `OWN_SHOP` | C’est votre boutique : un autre administrateur s’en occupe. | This is your shop: another administrator handles it. |
| « À traiter » | Les sorties d’argent sont arrêtées | Money going out is stopped |
| « À traiter » | {count, plural, one {# versement attend} other {# versements attendent}} votre décision | {count, plural, one {# payout is} other {# payouts are}} waiting for your decision |
| Journal | Versement relancé / Versement annulé / Numéro de versement confirmé bon | Payout sent again / Payout cancelled / Payout number confirmed as good |

The implementer checks the stop codes against 08-14's `disbursement-rule.ts`: the seven of today each have a line, and a new one reads « any other cause ».

## Security Questions (for the STRICT review)

- Can an old page, a double click or two owners send one payout twice, or lift a stop nobody read?
- Can anyone but an `ADMIN` reach a route? Can an admin pay their own shop faster?
- Does a refusal after `resume` roll everything back?

## Test Plan

- **e2e:** criteria 1 to 10, 12, with 08-14's simulated provider. **Races (3, 6):** a transaction held open.
- **Break on purpose:** the payout locked before the disbursement; `payableNumberNow` not read; the `stopId` taken fresh by the server; `OWN_SHOP` removed; `cancel` writing the ledger a second time.
- **Web:** each cause and reason, both languages. Browser (`cdt`): simulate a 307, restart; hold a payout, send it again; cancel one.

## Read again as an attacker (01/01/2027)

| Tried | Found | Now |
|---|---|---|
| Two clicks on « Relancer » | The second finds `QUEUED` | 409, one call |
| Restart from a page open since yesterday | It would lift today's stop | `stopId` from the page |
| « Annuler » on a payout whose answer is on its way | 08-14 refuses while a part is asked | Criterion 6 |
| « Annuler » then the batch's next pass | Paid again, maybe minutes later, against the owner's wish | The dialog says it |

## Cross-review (01/01/2027)

- Signed out reads 404 on the guichet's routes (D2), not 401.
- An unknown payout is answered in 08-17; withdrawals are 08-16.
- Restarting after `DAILY_LIMIT` while the 24 h are still full: the page says it will stop again.
- « Argent » tab: one rule for the five stories; the held reasons' texts are one component, used by 08-20.

## Acceptance Traceability

1. `apps/api/test/payouts-desk.e2e-spec.ts::criterion 1: a restart opens the gate, journals who and why, and each queued payout leaves once; twice is one`, `::criterion 1: two clicks at the same moment are one restart`
2. `apps/api/test/payouts-desk.e2e-spec.ts::criterion 2: a newer stop than the one shown is not lifted; the page then shows the new cause`; `apps/web/__tests__/admin-money-payouts.test.tsx::a newer stop: says so, and shows the new cause`
3. `apps/api/test/payouts-desk.e2e-spec.ts::criterion 3, D3: sends only what was not paid, then the payout is settled once`, `::criterion 3: clicked in two tabs at once: one resume, one call of 4 001 F, one journal line`
4. `apps/api/test/payouts-desk.e2e-spec.ts::criterion 4: a suspended shop: 409 and nothing changes; « Annuler » works` (and « a changed number », « a blocked number »)
5. `apps/api/test/payouts-desk.e2e-spec.ts::criterion 5, D1: the whole amount goes back, once; the next day’s batch pays it again`, `::criterion 5, D2: 9 999 already paid is settled, 4 001 goes back`
6. `apps/api/test/payouts-desk.e2e-spec.ts::criterion 6: « Annuler » first: the job passes the row by, then finds it cancelled`, `::criterion 6: the job first: « Annuler » waits, then is refused; the money left once`, `::criterion 6: « cancel » holding, « resume » at the same time: they go one after the other` (and the other order), `::« resume » holds no lock on the payout while it waits for the disbursement` (and « cancel »)
7. `apps/api/test/payouts-desk.e2e-spec.ts::criterion 7: an unknown payout: the three actions answer 409 and the row offers none`; `apps/web/__tests__/admin-money-payouts.test.tsx::an unknown payout says nobody knows, with no button`
8. `apps/api/test/payouts-desk.e2e-spec.ts::criterion 8: the next batch pays the same number in a new payout; once only; refused again, it blocks again`, `::twice at the same moment: one line, the second refused`
9. `apps/api/test/payouts-desk.e2e-spec.ts::a shop, a reader and signed out get 404, an admin without the second factor 403; nothing is written`, `::an admin who owns the shop cannot act on its payouts: 409 OWN_SHOP; the gate is not concerned`
10. `apps/api/test/payouts-desk.e2e-spec.ts::no reason, 9 or 301 characters, an amount or a number: 400 and nothing changes`
11. `apps/web/__tests__/admin-money-payouts.test.tsx::says why it stopped: %s`, `::%s %s: the state and the reason in plain words, never the code`, `::at 390 px the dialog is a bottom drawer`, `::its sentences in %s`; `apps/api/test/payouts-desk.e2e-spec.ts::what needs a decision: held, unknown and a refused number still blocking; all of them otherwise, no whole number`. Horizontal overflow and the look at 390 and 1440 px, `/fr` and `/en`: checked in a browser after the review 1 fixes (tasks.md).
Review 1: `apps/api/test/payouts-desk.e2e-spec.ts::held yesterday, cancelled today between two passes: the next pass, ten minutes later, pays it again`, `::a held payout of a shop that cannot be paid now offers no « Relancer », and says so`, `::a queued payout says it waits while the gate is stopped or MONEY_OUT is off, never while a part is under way`; `apps/web/__tests__/admin-money-payouts.test.tsx::no sentence of a decision names tomorrow or 10:00 (%s)`, `::says why it stopped: %s` (`RESTORE`), `::after a restore: says to compare every transfer, in English too`, `::the gate’s line missing: no restart button, which could only fail; the runbook instead`, `::restarted while MONEY_OUT is off: never says money leaves again`.

Review 2: `apps/api/test/payouts-desk.e2e-spec.ts::one registry of hooks and one set of doors in the whole API: with two, « Annuler » would answer 500`, `::after a restore, a later serious stop is shown beside it and RESTORE stays; restarting needs the latest stop`, `::no « Relancer » while the 24 h have no room for what is left, by the page or the API: resumed, it would stop everything`, `::the room asked is for what is left only, D2: 4 001 F beside the 9 999 F already sent`, `::what is left above the whole daily limit: no « Relancer », by the page or the API, whatever the time`; `apps/web/__tests__/admin-money-payouts.test.tsx::after a restore, a later cause is named beside it, and the restart still names the latest stop`, `::a held payout %s: no « Relancer », and why`.

`apps/api/test/refunds.e2e-spec.ts` (08-07's, merged) failed once: its paying numbers and its shops' payout numbers were each the clock plus the counter, and could be equal (`8 × counter − 89` ms apart; 279 ms in a run that measured 220). Both now come from the counter alone. Refunds read only `PaymentIntent.msisdn`.

12. `apps/api/test/payouts-desk.e2e-spec.ts::« resume »` and `::« cancel »` under « criterion 12: a crash before the commit leaves nothing », `::« Le numéro est bon » and the restart`

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the code: no table, no migration. Payouts go on; a held one waits. `numberClearedAt` already written stays true.

## Review findings

### Round 1 — FAIL (Opus, money and access, with the browser) on b3c8512f

Money logic, lock order, access and masking hold; two sentences mislead the owner at the moment of a decision.

- [x] P2 `fr.json:5035`, `en.json:5035` (`payout-actions.tsx`) — « Annuler » says the money leaves « demain matin »; the batch blocks only the same Douala day and passes every 10 min from 10:00 to 11:50, so a payout held yesterday and cancelled today at 10:12 leaves at 10:20 — fix: a sentence that is always true (« repartiront au prochain envoi, peut-être dans les minutes qui suivent. Pour l'empêcher, bloquez d'abord son numéro ou suspendez d'abord la boutique. »); same for « Le numéro est bon » (`:5042`, « au prochain envoi de 10 h »); correct plan.md, spec.md and the web test; add an e2e « held yesterday, cancelled today between two passes ». — Both sentences, the done toast and the API description no longer name a day or an hour (« dès le prochain envoi, peut-être dans les minutes qui suivent »); plan, spec and web tests corrected; e2e « held yesterday, cancelled today between two passes ».
- [x] P2 `gate-band.tsx:11` (`CAUSES`) — the stop code `RESTORE`, written by SQL in `docs/ops/backups.md` step 3, falls back to « un envoi n'a pas eu de réponse sûre »; the owner could restart after checking one transfer and pay all the restored ones twice — fix: its own sentence in fr and en (database restored, compare every send with MMGate, step 7 of the restore, before restarting), with a test. — `RESTORE` has its own sentence in fr and en, with web tests.
- [x] P3 `payouts-panel.tsx:85`, `fr.json:4982` — restart toast says money leaves again while `MONEY_OUT=off` — fix: another text when `enabled` is false. — Another toast when `enabled` is false.
- [x] P3 `fr.json:4980` — « partiront aussitôt » is false beyond the 24 h room — fix: « partiront dans la limite des 24 h ». — « partiront, dans la limite des 24 h ».
- [x] P3 `payout-desk.service.ts:236` — « Relancer » offered on a suspended shop, always 409 — fix: do not offer it, and say why. — Not offered when the shop cannot be paid on that number (suspended, changed or blocked), by the same `payableNumberNow` comparison as « Relancer » itself; the row says why (`notPayable`).
- [x] P3 a queued payout reads « En route » while the gate is stopped or `MONEY_OUT` is off — fix: say it is waiting. — « Attend de partir » (`waiting`): queued, no part under way, gate stopped or `MONEY_OUT` off.
- [x] P3 `fr.json:5065` — « Annulé par vous. L'argent est revenu à la boutique » is wrong for another admin and for a payout already part paid — fix: neutral wording with the remainder. — « Annulé. La part non envoyée est revenue à la boutique. » The row already shows what had been sent.
- [x] P3 a missing `MoneyOutGate` row shows a restart button that answers 500 — fix: no button, point to the runbook. — No button; the sentence names the runbook section and code. Read as « stopped with no date », which the database allows only without the row.
- [~] P3 `payout-desk.service.ts:220` — one payability query per refused number on every read — fix: one query for the page if it stays simple and uses the same rule as the sender; otherwise refuse with the reason. — Not done: one query for several shops means rewriting the sender's own `payableNumber` SQL (also used under lock by the batch, `FOR SHARE`) or writing a second copy of the rule. Both are refused here. The read is one per shop whose latest payout has a refused number, plus (new) one per held or `REFUSED` row, 20 a page at most.
- [x] Proof scan: test renamed in `payouts.e2e-spec.ts:1028` (criterion 20) — name it under `## Test Exemption`. — Named under `## Test Exemption` in tasks.md.

Open point for the reviewer (logic not changed): a later serious stop (unknown answer, mismatch) does **not** replace `RESTORE` — `DisbursementBook.stop` replaces only `BENIGN_STOPS`, and `UNKNOWN_ANSWER` for a `MISMATCH`; `RESTORE` is in neither (read in the code, not run). The restore warning therefore stays, and the other way round is what to judge: the page does not show the new serious cause. The stop gets a new id (a restart from an older page answers `STOP_CHANGED`), the journal holds the cause, and an unknown payout is listed in « À décider » with no button.

### Round 2 — PASS (Opus)

Six P3, all fixed before close.

- [x] P3 `disbursement-book.ts:125`, `fr.json:3283`, `en.json:3311` — after `RESTORE`, a later serious stop changes the stop id (409 « Une nouvelle alerte est arrivée ») but is never shown; a page opened afterwards lifts both without naming the second — fix: keep `RESTORE` on screen and show the later cause, from the latest `MONEY_OUT_STOPPED` entry newer than `stoppedAt` with another cause. Restarting still needs the latest stop's id. Nothing that stops or sends money changes. — `laterStop` for `RESTORE`; e2e and web tests.
- [x] P3 `fr.json:5070`, `en.json:5070` (`REFUSED`, `REFUSED_NOT_PAYABLE`) — « L’argent est revenu » is false when a part was already paid — fix: « La part non envoyée est revenue dans le solde de la boutique. » — « La part non envoyée est revenue… », both variants, both languages.
- [x] P3 `payout-desk.service.ts:156` — resuming a payout larger than the 24 h room makes the next run stop the gate for everyone (`DAILY_LIMIT`), refunds included — fix: say it in the dialog with the time room comes back, or refuse until there is room. — Refused until there is room (`PAYOUT_NO_ROOM`), the row says from when. Why: Decisions.
- [x] P3 `payout-desk.service.ts:257`, `fr.json:5063` — « Relancer » offered on `ABOVE_DAILY_LIMIT`, held again at once — fix: hide it while the next part exceeds the daily maximum, and refuse it on the server the same way. — Refused while what is left is above the daily maximum (`PAYOUT_ABOVE_DAILY_LIMIT`), which covers the next part.
- [x] P3 `fr.json:4976`, `en.json:4976` — `MISMATCH` says there was no sure answer; MMGate answered another amount or number — fix: its own sentence. — Own sentence in fr and en.
- [x] P3 `fr.json:5062` (`ORIGIN_REFUSED`), `fr.json:5067` (`NOT_SENT`) — reasons not always true — fix: « La boutique ne pouvait pas être payée sur ce numéro au moment de l’envoi » ; « Tout ou partie… ». Same in English. — Both sentences rewritten in fr and en.

### Round 3 — PASS (Opus, check of the round 2 fixes)

Six P3: five fixed, one set aside.

- [x] P3 `fr.json:3303`, `en.json:3337` (`PAYOUT_ABOVE_DAILY_LIMIT`), `payout-desk.service.ts:179` — « relancé, ce versement arrêterait toutes les sorties d’argent » is false with no piece size: the payout alone is held again (`takeNext`) — fix: say it cannot leave again and that « Annuler » sends it back to be paid in several payouts; same hint on the row; comment corrected. — « Ce qui reste à envoyer dépasse la limite de 24 h : ce versement ne peut pas repartir. Annulez-le : l’argent revient à la boutique et repartira en plusieurs versements. » The batch queues 90 % of the limit at most, so what is above it leaves in two payouts or more.
- [x] P3 `payout-desk.service.ts:299` (`notOfferedRoom`) — the time holds only if nothing else leaves before — fix: say so, and name « Annuler ». — « … Si rien d’autre ne part d’ici là, elle se libère à partir du {at}. « Annuler » rend à la boutique ce qui n’est pas parti. »
- [x] P3 `payout-desk.service.ts:125`, `docs/ops/backups.md:212` — after a restore over a stop, `coalesce` keeps its older `stoppedAt`, and its cause is shown or hidden by chance (`at > stoppedAt`) — fix: name the latest cause journaled since the last restart, whatever the dates. The restore's SQL is not changed: it stays safe to run twice. — e2e « restored over a stop already there », the step run twice.
- [~] P3 a resumed payout can pass an older refund that waits for room — set aside: one rule for what passes first, for the batch and for « Relancer », belongs to 08-20.
- [x] P3 `heldReasons.why.TRIES_EXHAUSTED`, `NOT_SENT` — « relancez » above « « Relancer » n’est pas proposé » — fix: no instruction to send again without the button. — « Trop de refus en 24 h. » ; « Tout ou partie de la somme n’est pas partie après un doute. Vérifiez chez MMGate. »
- [x] P3 `roomAt` — no test mixed transfers waiting and calls already made. — e2e « from when it fits counts the calls made and the transfers waiting together ».

