# Tasks — Story 14-05

## Status: done

## Pre-Implementation

- [ ] Epic 07 (07-06) landed on `develop` — not yet: 07-06 is closed (done) but waits for 07-05's PR; this branch merges `story-07-06-seller-parcels` (e423d7d), so its PR lands after 07-06's
- [x] Read this story's `spec.md`, `plan.md`, `common/mail/*`, 07-06's `markPaid`

## Implementation

- [x] Failing e2e (spy sender) — first red on a fixture constraint; once fixed, two mutations of `markPaid` (no email; an email on every call) each turned it red (5/5 and 1/5 failing)
- [x] Template fr/en; after-commit send on `PAID`; idempotency

## Validation

- [x] Commands of `plan.md` green, via `binah-heavy` — the story's one verify at closure (owner's rule, 12/12): typecheck, test, lint, lint:deps ok (`.coding-flow/runs/2026-12-12T19-23-04-016Z-verify.json`)
- [ ] Dev: `order:mark-paid` prints the email through the dev adapter — wired (`createMailSender()`, `settled()` awaited before the database closes; unit-tested in `scripts/mark-paid.spec.ts`), not run against the dev database

## Human to-do

- [ ] (before: deploy) Deploy 14-05 together with or after 07-07: the email's « Voir le colis » button opens `/<locale>/seller/orders/<ref>`, the parcel page story 07-07 builds (before it, the link reaches the not-found page).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | one email per paid order, none on a repeat | `apps/api/test/new-order-email.e2e-spec.ts::one email, idempotent: ref, titles, mode, total, deadline and the parcel link; a second markPaid sends nothing` |
| 2 | sender failing: still PAID, failure logged | `apps/api/test/new-order-email.e2e-spec.ts::sender fails: the order is still PAID and the failure is logged, without the address` |
| 3 | owner's language (en, French when unset) | `apps/api/test/new-order-email.e2e-spec.ts::english owner: subject and body in English, link under /en; no locale: French` (French: the other e2e cases, owners without locale) + `apps/api/src/orders/new-order-mail.spec.ts::one book: singular, totals grouped per language, the hour in Douala` |
| 4 | no buyer phone or address | `apps/api/test/new-order-email.e2e-spec.ts::the email holds neither the buyer’s phone, name nor address` |

Edge cases: `apps/api/test/new-order-email.e2e-spec.ts::an order ended before payment, or a shop whose owner account is deleted: no email (the latter logged)`; wording rules (titles cut at 3, « demain », grouping, courier) in `apps/api/src/orders/new-order-mail.spec.ts`.

## Result

- `apps/api/src/orders/new-order-mail.ts` (new): the fr/en email of a paid order (`NewOrderFacts` has no buyer field).
- `apps/api/src/orders/mark-paid.ts`: `markPaid` sends it, detached, only from the call that moved the order to `PAID`; `tellShop` reads the facts after the commit, skips (warn) a shop with no live owner; `settled()` for the dev script.
- `apps/api/src/orders/scripts/mark-paid.ts`: the dev script builds `OrderPayments` with the env's mail sender and waits for `settled()`.
- Tests run (targeted, 12/12): `test/new-order-email.e2e-spec.ts` 5/5 and `test/mark-paid.e2e-spec.ts` 7/7 on a test database (`binah-heavy`); `src/orders` unit 41/41 (`new-order-mail.spec.ts` 4, `scripts/mark-paid.spec.ts` 5); API `tsc --noEmit` and `oxlint` on the touched files clean; `lint:deps` no violation. Full suite: at closure.
- Mutation check by hand: without the send, 5/5 e2e fail; sending on every call, the idempotency case fails.
- Risk: an API crash between the commit and the send loses that one email (no outbox, Decision); the order still shows in « Vos colis ».

### Rollback Notes
