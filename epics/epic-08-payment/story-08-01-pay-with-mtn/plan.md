# Plan — Story 08-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + migration (`PaymentIntent`, `ProviderOperation`, enums) and its `.down.sql`;
- `apps/api/src/payments/{payments.module,payments.service,payments.controller,payments.dto,payment-poller.service}.ts` (+ specs);
- `apps/api/src/payments/provider/{payment-provider,normalise,mmgate.provider,simulated.provider,provider.config}.ts` (+ `normalise.spec.ts` table);
- `apps/api/src/payments/public/index.ts`; `.dependency-cruiser.cjs` (`payments-boundaries`, `payments-public-only`);
- `apps/api/src/orders/public/index.ts` (expose `markPaid` for `payments`), `apps/api/src/orders/scripts/*` (dev script refused in production);
- `apps/api/src/common/throttler/per-user-limits.ts` (`perUserPayment`), `cron-lock-coverage.spec.ts`, `packages/shared/src/audit.ts`;
- `apps/api/test/payments.e2e-spec.ts`;
- web: `apps/web/app/[locale]/(reader)/orders/[ref]/pay/*`, `components/payments/*`, `messages/{fr,en}.json` (`payment.*`); OpenAPI regenerated.

Search anchors: `markPaid`, `OrderPayments`, `payment.config`, `CronLock`, `PER_USER_LIMITS`, `AUDIT_KINDS`, `PENDING_PAYMENT`.

Execution mode: `STRICT`. Scout pre-step: yes (every reader/writer of `Order.status` and `markPaid`; checkout 07-04; order page 07-05).

Avoid: changing `markPaid`'s contract or transitions; any ledger entry (08-04); Orange UI (08-02).

Validation focus:
- the operation row exists before any HTTP call, and no second collection for an open/unknown intent;
- only the job (server) confirms; no route lets a browser mark paid;
- token never logged; production refuses the simulated provider.

## Technical Notes

- `nextPollAt` with backoff lives on the row; the job selects due rows `FOR UPDATE SKIP LOCKED`, so a crash loses nothing.
- The simulated provider keeps its scripted state in memory keyed by IDOPER; e2e tests advance it through a test-only hook, never over HTTP in production builds.

## Decisions

- Polling, not webhooks: MMGate has none (study §4.3). Rule A4's « verified callback » is read as « a server-side read of the provider's state ».
- `UNKNOWN` is never resent automatically: a resend could charge twice; resolution is by IDOPER or by the owner (08-09).

Taken during the implementation — Assumption (owner absent):

- Settlement is split out: `PaymentSettlement` (held by the job only) pays through `markPaidIn`; the controllers' `OperationBook` cannot reach `OrderPayments`. `mark-paid.e2e-spec.ts` walks the graph and stays as it was.
- `orderOutcome` is `EXPIRED` when the hold ended and the sweep has not run, `PAYMENT_EXPIRED` once it has.
- The job runs every 5 s: 5 readers, 60 s of work, a lease on `nextPollAt` so that a crash frees the row by itself.
- Web messages live in `orders.payment` (both client segments that render the order already carry `orders`).
- A failed read of the provider goes to Sentry once per change of kind, not at every poll.
- The help page's « Comment payer ma commande ? » says how to pay with MTN, and Orange « bientôt »; its test follows.

Taken while fixing review round 1 — Assumption (owner absent):

- Money received for an order that ended, or that something else had paid, reads `REFUND_DUE`: « Paiement reçu, à vous rembourser », with no date (08-07 sends it). While the operation of an ended order is still open, the state is `CHECKING` and `orderEnded` is true: « Ne validez plus la demande ».
- The buyer cannot cancel while an operation is open, unknown or received. `orders` never imports `payments`: `payments` registers a guard in `OrderCancelGuards`. The cancel and « Payer » both take the order's lock, so one of them sees the other.
- « Remettre dans le panier » is held back on the web only: the API route puts books in a cart and moves no money.
- At least 2 minutes of hold left to start a payment.
- The provider's answer is written again after 0.2, 1 and 3 s. After that the operation id and the IDOPER are reported, for the owner to settle.
- The paying number of a deleted account keeps its last 2 digits once nothing is open or owed. For a paid order that is 30 days after an undisputed handover. The job masks what could not be masked at the deletion. 08-07 must add its refunds to `closedWhere` (`payer-number.ts`).
- The limit per paying number (5 an hour) counts in the process's memory, as every limit of 14-03 does.
- The intent's `EXPIRED` status is removed: the order carries the expiry. The migration was changed in place, as it is not merged.
- `ETAT 201` with an IDOPER is followed until a status read says how it ended.
- `PAYMENT_EXPIRED` reads « Non payée à temps · livres remis en rayon »: « Paiement non reçu » was false when the money came late.
- API contract: `PaymentDto.state` gains `REFUND_DUE` and `orderEnded` is new. The web app is updated in the same change.

Taken while fixing review round 2 — Assumption (owner absent):

- « Payer » is refused for a shop suspended since the order (409 `ORDER_SHOP_UNAVAILABLE`); the reader may cancel. Locks: account, intent, order, shop.
- A collection answer that carries an IDOPER is followed whatever its code. `ETAT 500` or `501` without one is `UNKNOWN`, no longer a failure to retry, until MMGate answers questions 12 and 13.
- The limit per paying number is also 3 an hour from one account. Only what reaches the provider counts.
- A settlement that cannot be written is tried 3 times, then read again 5 s later while the operation is under 15 minutes old.
- `REFUND_DUE` also covers money for an order something else had paid. Its reader sees it on `/pay` only: the page of a paid order does not read the payment.

Taken while fixing review round 3 — Assumption (owner absent):

- Orange's numbers are 69, 655 to 659, 686 to 689 and the whole of 64 (Google's libphonenumber, carrier data for 237, read on 30/12/2026: https://github.com/google/libphonenumber/blob/master/resources/carrier/en/237.txt). The MMGate study lists no prefix. 62 is Camtel; 66, 684 and 685 are Nexttel. Only Orange's are refused: any other number still goes to MTN, so a wrong one still waits for the hold's end.
- Two accounts can still use up a number's allowance (3 + 2 an hour). Accepted: the limit exists to stop prompts on a stranger's phone, and the number's owner may pay with another one or order later. A tighter rule would refuse families who share a number.
- An order that ended unpaid reads « Réservation terminée · livres remis en rayon » everywhere. « Non payée à temps » was false when money came or was being checked, and the list of orders does not read the payment.
- A lost commit answer on the third and last try still sends no email: the order is paid and shows in the shop's parcels. Nor does it alert, if that commit was the move to `REQUIRES_REVIEW`: the row still says so.

Taken while fixing review round 4 — Assumption (owner absent):

- Known limit: a run of the job holds the cron lock until its last status read answers, up to 30 s. A slow read of another order can then delay the last reads before a hold ends, and a payment confirmed in those seconds is read after it: owed back (`REFUND_DUE`), never lost. Not fixed here: a line is in 08-09's spec.
- 09-05's two texts, merged from `develop`, said any refund « sera traité avec le paiement ». The payment is there now, so they say what is true without a date: « Tout remboursement décidé est dû au lecteur » (both parties) and, on the owner's desk, « Aucun argent ne part d’ici ». 09-05's test follows. 08-07 replaces them with the refund's state.

## Security Questions (for the STRICT review)

- Can a client mark an order paid, or reach `markPaid`, by any route?
- Can a replay or double tap send two collections?
- Is the token absent from logs, Sentry, errors and OpenAPI?
- Can a reader pay (or see the state of) another reader's order?

## Test Plan

- Unit: `normalise.spec.ts` (every documented and probed body), backoff schedule, provider config refusal.
- e2e: `payments.e2e-spec.ts` with the simulated provider (success, refusal, timeout, late 400, replay, roles).
- Web: payment screen states. Browser: 390/1440 fr/en.

## Acceptance Traceability

| Criterion | Test |
| --- | --- |
| 1. …0: one intent, one operation, `ACCEPTED` → `SUCCEEDED`, the order paid, one journal line, « Payée » | `apps/api/test/payments.e2e-spec.ts::…0: asked, then confirmed by the job alone: one intent, one operation, the order paid, one journal line`; `apps/web/__tests__/payment.test.tsx::waits with the amount and the number, reads every 3 s, and says « C’est payé » only when the API does` |
| 2. « Payer » again or replayed: no second collection, the same payment | `apps/api/test/payments.e2e-spec.ts::« Payer » again, replayed or at the same time: the same payment, one collection sent`; `apps/web/__tests__/payment.test.tsx::a payment under way is followed, never asked again` |
| 3. …3 refused: `FAILED`, the order still awaits payment, « Réessayer » | `apps/api/test/payments.e2e-spec.ts::…3: refused on the phone: failed, the order still awaits payment, and a new try is a second operation of the same payment`; `apps/web/__tests__/payment.test.tsx::refused on the phone: why, and « Réessayer » asks again then waits` |
| 4. …9 timeout: `UNKNOWN`, never resent, « Vérification en cours » | `apps/api/test/payments.e2e-spec.ts::…9: a timed-out collection is unknown, never resent nor read as paid or failed`; `apps/web/__tests__/payment.test.tsx::a timed-out payment (the API says CHECKING) reads « Vérification en cours » at once and asks nothing` |
| 5. 400 after the hold ended: not paid, `orderOutcome = EXPIRED`, one `PAYMENT_UNMATCHED` line | `apps/api/test/payments.e2e-spec.ts::paid after the reservation ended: the order is not paid, the operation says why, one PAYMENT_UNMATCHED line`; `apps/web/__tests__/order-page-payment.test.tsx::%s, money received: said received and owed back, no books back in the cart` |
| 6. every body of the study: the expected kind, and no other module reads a raw `ETAT` | `apps/api/src/payments/provider/normalise.spec.ts` (the `it.each` table, one row per body of the study); `apps/api/src/payments/payments-writes.spec.ts::only normalise reads a raw ETAT` |
| 7. production refuses the simulated provider or a missing token; the token in no log nor Sentry event | `apps/api/src/payments/payments.boot.spec.ts::production with the simulated provider refuses to build, naming PAYMENT_PROVIDER`; `apps/api/src/payments/payments.boot.spec.ts::production without the token refuses to build, naming MMGATE_API_TOKEN`; `apps/api/src/payments/provider/providers.spec.ts::a timeout or a network error is ProviderUnreachable, naming neither the URL nor the token`; `apps/api/test/payments.e2e-spec.ts::the token is in nothing logged, reported, stored nor answered when the provider fails (criterion 7)` |
| 8. another reader, the shop or the owner: 404 / 403, nothing sent | `apps/api/test/payments.e2e-spec.ts::another reader, the shop’s side or the owner: 404, signed out: 401, nothing written nor sent` |
| 9. 390 and 1440 px, `/fr` and `/en`, the boards with shadcn components only | `apps/web/__tests__/payment.test.tsx::every state speaks English on /en, no message missing`; the match with the boards is proved outside verify, by the browser check (tasks.md Result), 390 px and 1440 px, each in `/fr` and `/en` |

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; the migration only adds tables and enums (`.down.sql` drops them). `order:mark-paid` still works in dev.

## Review findings

### Round 1 — FAIL (security, money, concurrency; two independent reviewers) — 0 P1, 5 P2, 12 P3

- [x] P2 apps/web/app/[locale]/(reader)/orders/[ref]/page.tsx:32, components/cart/order-view.tsx:55, components/orders/order-actions.tsx:80, apps/api/src/payments/payment-state.ts:39 — a payment in flight or received is hidden once the order is `PAYMENT_EXPIRED` or `CANCELLED` (« Paiement non reçu », « Remettre dans le panier »): the reader pays twice; `/pay` says « L'opérateur ne nous a pas encore répondu » for money received — fix: read the payment on those statuses too, show its link and « ne payez pas de nouveau », hold back « Remettre dans le panier »; no cancelling while an operation is open (web and API); a state and a sentence of its own for money received on an ended order; web tests for each, e2e through the real cancel route. Done: `REFUND_DUE` and `orderEnded` in the API; the order page reads the payment of an ended order; `ORDER_PAYMENT_UNDER_WAY` on cancel.
- [x] P2 apps/web/components/payments/pay-order.tsx:63, lib/payments.ts:45-48 — a lost or slow answer to « Payer » says nothing was requested although the phone may show the request (Next's proxy also cuts at 30 s, like the provider timeout) — fix: on failure read `payments/current` and follow the payment if there is one, else words that claim nothing; proxy timeout above the provider's; test a 500 and a network error followed by `WAITING_PHONE`. Done: `paymentAfterLostAnswer`; `proxyTimeout` 45 s.
- [x] P2 apps/api/src/payments/payments.service.ts:111, operation-book.ts:54-67 — a database failure after `collect` loses the IDOPER with no trace — fix: retry the write with a short backoff; on final failure log and report the operation id and the IDOPER; test with a first write that throws. Done: written again after 0.2, 1 and 3 s, then `PAYMENT_ANSWER_LOST` with operation and IDOPER.
- [x] P2 epics/epic-08-payment/index.md:106, payments.module.ts — no `AccountDeletionHooks` hook: the paying number (maybe a relative's) stays in clear for ever — fix: register the hook, money rows kept, the number masked once nothing is open or owed; what 08-07 must keep for a refund is said in Decisions and in 08-07. Done: `payer-number.ts`; 08-07 updated.
- [x] P2 spec.md criterion 9 — ticked, but `/en` at 390 px and `/fr` at 1440 px were not looked at — fix: look at both. Done: both looked at (tasks.md Result).
- [x] P3 provider/normalise.ts:82-91 — the answer's IDOPER is not compared with the one asked, and `'0x190'` reads as 400 (paid) — fix: another IDOPER is `unknown`; decimal digits only. Done.
- [x] P3 mmgate.provider.ts:48 — redirects are followed with `X-Partner-Token` — fix: `redirect: 'error'`. Done.
- [x] P3 normalise.ts:99 — `ETAT 201` with an IDOPER is final `CANCELLED`, « Rien n'a été débité » and a retry — fix: follow the IDOPER or go `UNKNOWN`; without one, a sentence that does not blame the phone; question added to the MMGate list. Done: followed with an IDOPER; without one, `not_sent`; MMGate question 11.
- [x] P3 payments.service.ts:37,51,64,93 — the latest operation is chosen on an app clock read before the lock; a skewed instance gives 500 on `ProviderOperation_one_open` — fix: database time under the lock, or the open operation first; that conflict answers the existing payment. Done: database clock and the open operation first; the conflict answers the existing payment.
- [x] P3 operation-step.ts:26, payment-poller.service.ts:59, payment-settlement.service.ts:72 — a timed-out collect, a stale `SENDING` and `REQUIRES_REVIEW` alert nobody — fix: one error-reporter code each. Done: `PROVIDER_UNREACHABLE`, `PAYMENT_SENDING_STALE`, `PAYMENT_REQUIRES_REVIEW`.
- [x] P3 payment-settlement.service.ts:55-59 — `markPaidIn` on an order already paid records a normal success — fix: expose `moved`, record it as unmatched. Done: `orderOutcome = ALREADY_PAID`, `PAYMENT_UNMATCHED`.
- [x] P3 payments.service.ts:48 — a collection can start with one second of hold left — fix: a minimum remaining time (2 min), said to the reader. Done: 409 `PAYMENT_TOO_LATE`.
- [x] P3 the 5 s job runs in every e2e app — fix: not scheduled under `NODE_ENV=test`. Done.
- [x] P3 intent status `EXPIRED` never written, `paymentOrderById` unused by the job — fix: write or remove the first, delete the second. Done: both removed.
- [x] P3 no limit per paying number: any account can send prompts to a stranger's phone — fix: a limit per number too. Done: 5 an hour per number, `PAYMENT_NUMBER_LIMIT`.
- [x] P3 orders/[ref]/page.tsx — a failing `payments/current` breaks the whole order page — fix: the page renders, without claiming anything about the payment. Done.
- [x] P3 tasks.md — nothing says production must not open payment to readers before refunds (08-07) and the review queue (08-09) — fix: a `## Human to-do` line (before: deploy). Done.

### Round 2 — FAIL (money and security: 1 P2, 9 P3) / PASS (spec, tests, screens: 9 P3)

- [x] P2 apps/api/src/payments/payments.service.ts:61-76, orders/payment-facts.ts:33-46 — « Payer » collects for a shop already suspended; the money can only be owed back — fix: under the order's lock, `orders/public` says whether the shop can still take the order (`Store` lock after the order's, `FOR SHARE`, as `payIn`); otherwise 409 and `collect` never called; e2e that suspends before « Payer »; the page says why. Done: 409 `ORDER_SHOP_UNAVAILABLE`; `shopCanTakeOrder` is the one rule, shared with `payIn`.
- [x] P3 payments.service.ts:63 — « Payer » racing an account deletion leaves a number never masked — fix: `lockActiveAccount(tx, userId)` first in `begin`; test. Done: `lockActiveAccount` first, 401 once the account is gone.
- [x] P3 provider/normalise.ts:82-147, operation-step.ts:84 — a collect answer with an IDOPER and an unexpected code is dropped (500, 203, 600 even become `CANCELLED`: a retry could charge twice) — fix: any collect answer with an IDOPER is followed as accepted, and reported when its code is unexpected; rows in the table test. Done: any collection answer with an IDOPER is `accepted`; `PROVIDER_ACCEPTED_UNEXPECTED` when its code is not 200 or 201.
- [x] P3 normalise.ts, messages `failure.reasons.UNAVAILABLE` — 500/501 on a collect without IDOPER claims nothing was charged — fix: `UNKNOWN` until MMGate answers; question added to the MMGate list. Done: MMGate questions 12 and 13.
- [x] P3 payments.service.ts:71,98-102 — a stranger's attempts use up the paying number's allowance — fix: count only attempts that reach the provider, and cap each account per number below the global cap; test. Done: `PayingNumberLimit`: 3 an hour per account, 5 in all; a place is given back when nothing is sent.
- [x] P3 pay-order.tsx:66, lib/payments.ts — the number limit shows the generic message — fix: say it is this number, for an hour, and that another one works; fr and en. Done: `payment.numberLimited`.
- [x] P3 payments.service.ts:22 — `databaseNow` is wrong when the session is not in UTC — fix: `clock_timestamp() AT TIME ZONE 'UTC'`; test with a session in another zone. Done: `databaseNow`, tested from a Tokyo session.
- [x] P3 payment-poller.service.ts:79,99-101 — a settlement that fails once waits about 105 s and can miss the hold; the alert has no operation id — fix: retry the transaction, next read a few seconds later, `operationId` in the alert; test. Done: written again after 0.2 and 1 s, then read again 5 s later (the first 15 minutes); `operationId` in the alert.
- [x] P3 payment-state.ts:43,184 — money on an order something else had paid reads `PAID`, against the Decision (`REFUND_DUE`) — fix: test it first; unit test and the e2e's reader state. Done: `ALREADY_PAID` reads `REFUND_DUE`.
- [x] P3 order-view.tsx:50-68 — « En attente de paiement » and the hold line stand next to « à vous rembourser » — fix: hidden or replaced when `REFUND_DUE`. Done: « Paiement reçu » in place of the status, no hold line.
- [x] P3 order-view.tsx:66, messages `notice.underWay`, `checking.text` — promise a cancel that stays refused, and an answer nobody asks for — fix: say the order ends by itself when the reservation is over; no « as soon as ». Done: both sentences say the order ends by itself.
- [x] P3 order-view.tsx:61,70 — an unread payment says « reload before paying » above a « Payer » button — fix: button hidden; pending case in the test. Done: no « Payer » until the payment is read.
- [x] P3 payment-view.tsx:71 — the paid page is stale after the handover — fix: to the order page once past `ACCEPTED`. Done: `/pay` goes back to the order once ready, handed over or cancelled.
- [x] P3 payment-view.tsx — after 3 minutes nothing says the hold ended, and a failed « Check now » says nothing — fix: a slow read or a sentence with the hold's end; feedback on failure. Done: « s’il n’est pas confirmé avant 11 h 15 » (the hold's end), and a toast when the check fails.
- [x] P3 common/config/env.ts:84,209, docs/deployment.md:125 — `PAYMENT_NUMBER_LIMIT` described as per account — fix: per paying number. Done: env list and deployment.md.
- [x] P3 criterion 7 — no test fails if a log or a report carried the token — fix: one test on what is logged and captured when the provider fails. Done: e2e: six provider failures quoting the token; nothing logged, reported, stored nor answered holds it.
- [x] P3 payments.e2e-spec.ts:247-255, order-page-payment.test.tsx:115 — a count that depends on other tests, a status that does not exist — fix: filter by operation id; `PAID`. Done: filtered by operation id; `PAID`.

### Round 3 — FAIL (money and security: 1 P2, 5 P3; spec, tests, situations: 1 P2, 5 P3) — 0 P1

- [x] P2 apps/api/src/payments/payments.dto.ts:18,33, payments.service.ts:59, apps/web/lib/payments.ts:42, pay-order.tsx:39 — an Orange number (69…, 655 to 659) goes out as MTN: no request the page describes, and the order is blocked until its hold ends — fix: one shared `operatorOf(msisdn)`; a number known to be Orange answers 422 `PAYMENT_OPERATOR_UNAVAILABLE` before anything is written or sent; the web says it under the field, does not prefill such a number, and has the code's text; tests on `69…` and `655…` with `collect` never called. An unknown prefix is not refused. Done: `operatorOf` in `packages/shared` and its API twin, compared prefix by prefix by a test (the API never compiles that package); 422 before anything is written; not prefilled, said under the field.
- [x] P2 apps/web/messages/fr.json:3539, en.json:3539 (`help.topics.pay.hint`) — the help page still says mobile payment comes « bientôt » — fix: « MTN MoMo, sur votre téléphone »; assertion in help-page.test.tsx. Done: done; a test also refuses any text, fr or en, that waits for the payment.
- [x] P3 provider/normalise.ts:107-110 — a `600` with an IDOPER is followed though the study says a 600 creates nothing: another payer's money could pay this order — fix: never adopted, `duplicate`, the odd body reported; a unique conflict on `idoper` is final (no retry, `UNKNOWN`, its own alert). Done: `duplicate` whatever is beside it, reported as `PROVIDER_DUPLICATE_UNEXPECTED`; an IDOPER already followed: `UNKNOWN` at once, alert `PAYMENT_IDOPER_TAKEN`.
- [x] P3 normalise.ts:86 — a numeric IDOPER above 2^53 is rounded — fix: `Number.isSafeInteger`, else unknown and reported. Done: `unknown` on every route, reported.
- [x] P3 poll-schedule.ts:14 — reads 30 s apart can miss a payment confirmed just before the hold ends — fix: the next read never later than a few seconds before `holdExpiresAt` while the order is unpaid. Done: 10 s before the hold ends at the latest, then every 5 s until it does.
- [x] P3 payment-settlement.service.ts:52,60-69 — a retry after a lost commit answer never tells the shop — fix: the email goes when this operation is found settled as `PAID`; no second email otherwise. Done: the retry recognises its own settlement by `settledAt` and sends the email the lost try left.
- [x] P3 per-user-limits.ts — two accounts can still use up a number's allowance — fix: accepted, written in Decisions with its reason. Done: accepted, in Decisions.
- [x] P3 order-view.tsx:50 — « Non payée à temps » above money received or still being checked — fix: label and timeline follow the payment. Done: the status reads « Paiement reçu » or « Vérification en cours »; the label and the timeline's end say « Réservation terminée », true of every payment state.
- [x] P3 fr.json:2636, en.json:1006 — « Réessayez dans une heure » is useless on a 15-minute hold — fix: another number, or a new order later. Done: « Payez avec un autre numéro, ou repassez commande plus tard. »
- [x] P3 fr.json:2638, en.json:1008 — the notice hides that a refused payment can be tried again — fix: « S'il est refusé, vous pourrez réessayer avant la fin de la réservation. » Done: done, and what follows when nothing confirms it.
- [x] P3 fr.json:923,925,4275,4382, en.json:2372,2374,4275,4382 — account and dispute texts wait for a payment that is there — fix: reworded without a promise of refund date. Done: « Pour l’instant, indiquez votre numéro au moment de payer », « Ce remboursement vous est dû »; « paiement à venir » leaves the order page too, and an unused « arrive bientôt » text is deleted.
- [x] P3 later stories — written in their specs: 08-02 (`ProviderOperation_one_open` forbids a second open operation), 08-06 (`claim` and `giveUpStaleSending` do not filter on `kind`, `intentId` not nullable, `disburse` drops an IDOPER beside an error code and reads 500/501 as final), 08-07 (`disburse` too), 08-09 (`SUCCEEDED` needs an IDOPER). Done: in the four specs.
- [x] P3 proof scan — a test of help-page.test.tsx was renamed or removed without a line in `## Test Exemption` — fix: the line, with its reason. Done: in tasks.md, with the other test renamed here.

### Round 4 — PASS (last fixes and money, independent reviewer) — 0 P0, 0 P1, 0 P2, 5 P3

- [x] P3 apps/api/src/payments/payment-poller.service.ts:60-77, poll-schedule.ts:22 — a slow status read of another order can delay the last reads before the hold ends: a payment confirmed in the last seconds is missed (owed back, never lost) — fix: write the limit. Done: in Decisions, and in 08-09's spec.
- [x] P3 apps/api/src/payments/payment-settlement.service.ts:73-75 — when the lost commit answer was the move to `REQUIRES_REVIEW`, the retry never sends `PAYMENT_REQUIRES_REVIEW` — fix: carry it across tries as the shop's email is; test. Done: e2e seen red first.
- [x] P3 packages/shared/src/phone.ts:39, apps/api/src/common/phone/cameroon-phone.ts:28 — libphonenumber gives Orange the whole of 64, not only 640; 62 is Camtel; 66, 684 and 685 Nexttel — fix: `64\d`, comment and Decisions corrected. Done: the carrier file read again; 641123456 moved to Orange in both tests.
- [x] P3 apps/web/components/orders/orders-list.tsx:203 — the list says « En attente de paiement » when the money was received or is being checked — fix: a line in 08-07's spec. Done.
- [x] P3 messages `payment.notice.underWay` — « vous pourrez réessayer » : the same number and amount within about 10 minutes is refused as a duplicate — fix: another number, or a few minutes later; fr and en. Done.
