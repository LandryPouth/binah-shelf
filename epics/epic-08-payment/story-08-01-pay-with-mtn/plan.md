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
- A payment taken for an order that could not be paid (`PAYMENT_UNMATCHED`) reads « Vérification en cours », never « Réessayer »: the reader's money is out, 08-07 refunds it.
- Money rows keep the paying number when an account is deleted, as the order keeps its own copy. The epic's Boundaries mention a deletion hook: none is written here.
- The intent's `EXPIRED` status exists and nothing writes it yet.
- Web messages live in `orders.payment` (both client segments that render the order already carry `orders`).
- A failed read of the provider goes to Sentry once per change of kind, not at every poll.
- The help page's « Comment payer ma commande ? » says how to pay with MTN, and Orange « bientôt »; its test follows.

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

1. `apps/api/test/payments.e2e-spec.ts::…0: asked, then confirmed by the job alone: one intent, one operation, the order paid, one journal line`; `apps/web/__tests__/payment.test.tsx::waits with the amount and the number, reads every 3 s, and says « C’est payé » only when the API does`
2. `apps/api/test/payments.e2e-spec.ts::« Payer » again, replayed or at the same time: the same payment, one collection sent`; `apps/web/__tests__/payment.test.tsx::a payment under way is followed, never asked again`
3. `apps/api/test/payments.e2e-spec.ts::…3: refused on the phone: failed, the order still awaits payment, and a new try is a second operation of the same payment`; `apps/web/__tests__/payment.test.tsx::refused on the phone: why, and « Réessayer » asks again then waits`
4. `apps/api/test/payments.e2e-spec.ts::…9: a timed-out collection is unknown, never resent nor read as paid or failed`; `apps/web/__tests__/payment.test.tsx::a timed-out payment (the API says CHECKING) reads « Vérification en cours » at once and asks nothing`
5. `apps/api/test/payments.e2e-spec.ts::paid after the reservation ended: the order is not paid, the operation says why, one PAYMENT_UNMATCHED line`
6. `apps/api/src/payments/provider/normalise.spec.ts` (the `it.each` table, one row per body of the study; the names are the rows'); `apps/api/src/payments/payments-writes.spec.ts::only normalise reads a raw ETAT`
7. `apps/api/src/payments/payments.boot.spec.ts::production with the simulated provider refuses to build, naming PAYMENT_PROVIDER`; `apps/api/src/payments/payments.boot.spec.ts::production without the token refuses to build, naming MMGATE_API_TOKEN`; `apps/api/src/payments/provider/providers.spec.ts::a timeout or a network error is ProviderUnreachable, naming neither the URL nor the token`
8. `apps/api/test/payments.e2e-spec.ts::another reader, the shop’s side or the owner: 404, signed out: 401, nothing written nor sent`
9. `apps/web/__tests__/payment.test.tsx::every state speaks English on /en, no message missing`; the match with the boards is proved **outside verify**, by the browser check (tasks.md Result): phone in `/fr`, desktop in `/en`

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

- [ ] P2 apps/web/app/[locale]/(reader)/orders/[ref]/page.tsx:32, components/cart/order-view.tsx:55, components/orders/order-actions.tsx:80, apps/api/src/payments/payment-state.ts:39 — a payment in flight or received is hidden once the order is `PAYMENT_EXPIRED` or `CANCELLED` (« Paiement non reçu », « Remettre dans le panier »): the reader pays twice; `/pay` says « L'opérateur ne nous a pas encore répondu » for money received — fix: read the payment on those statuses too, show its link and « ne payez pas de nouveau », hold back « Remettre dans le panier »; no cancelling while an operation is open (web and API); a state and a sentence of its own for money received on an ended order; web tests for each, e2e through the real cancel route.
- [ ] P2 apps/web/components/payments/pay-order.tsx:63, lib/payments.ts:45-48 — a lost or slow answer to « Payer » says nothing was requested although the phone may show the request (Next's proxy also cuts at 30 s, like the provider timeout) — fix: on failure read `payments/current` and follow the payment if there is one, else words that claim nothing; proxy timeout above the provider's; test a 500 and a network error followed by `WAITING_PHONE`.
- [ ] P2 apps/api/src/payments/payments.service.ts:111, operation-book.ts:54-67 — a database failure after `collect` loses the IDOPER with no trace — fix: retry the write with a short backoff; on final failure log and report the operation id and the IDOPER; test with a first write that throws.
- [ ] P2 epics/epic-08-payment/index.md:106, payments.module.ts — no `AccountDeletionHooks` hook: the paying number (maybe a relative's) stays in clear for ever — fix: register the hook, money rows kept, the number masked once nothing is open or owed; what 08-07 must keep for a refund is said in Decisions and in 08-07.
- [ ] P2 spec.md criterion 9 — ticked, but `/en` at 390 px and `/fr` at 1440 px were not looked at — fix: look at both.
- [ ] P3 provider/normalise.ts:82-91 — the answer's IDOPER is not compared with the one asked, and `'0x190'` reads as 400 (paid) — fix: another IDOPER is `unknown`; decimal digits only.
- [ ] P3 mmgate.provider.ts:48 — redirects are followed with `X-Partner-Token` — fix: `redirect: 'error'`.
- [ ] P3 normalise.ts:99 — `ETAT 201` with an IDOPER is final `CANCELLED`, « Rien n'a été débité » and a retry — fix: follow the IDOPER or go `UNKNOWN`; without one, a sentence that does not blame the phone; question added to the MMGate list.
- [ ] P3 payments.service.ts:37,51,64,93 — the latest operation is chosen on an app clock read before the lock; a skewed instance gives 500 on `ProviderOperation_one_open` — fix: database time under the lock, or the open operation first; that conflict answers the existing payment.
- [ ] P3 operation-step.ts:26, payment-poller.service.ts:59, payment-settlement.service.ts:72 — a timed-out collect, a stale `SENDING` and `REQUIRES_REVIEW` alert nobody — fix: one error-reporter code each.
- [ ] P3 payment-settlement.service.ts:55-59 — `markPaidIn` on an order already paid records a normal success — fix: expose `moved`, record it as unmatched.
- [ ] P3 payments.service.ts:48 — a collection can start with one second of hold left — fix: a minimum remaining time (2 min), said to the reader.
- [ ] P3 the 5 s job runs in every e2e app — fix: not scheduled under `NODE_ENV=test`.
- [ ] P3 intent status `EXPIRED` never written, `paymentOrderById` unused by the job — fix: write or remove the first, delete the second.
- [ ] P3 no limit per paying number: any account can send prompts to a stranger's phone — fix: a limit per number too.
- [ ] P3 orders/[ref]/page.tsx — a failing `payments/current` breaks the whole order page — fix: the page renders, without claiming anything about the payment.
- [ ] P3 tasks.md — nothing says production must not open payment to readers before refunds (08-07) and the review queue (08-09) — fix: a `## Human to-do` line (before: deploy).
