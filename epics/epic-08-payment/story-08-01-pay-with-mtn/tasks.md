# Tasks — Story 08-01

## Status: in-progress

## Pre-Implementation

- [ ] Epic 07 and 09-01 landed (`ai-flow status`); read spec.md, plan.md, `docs/plans/payment-mmgate.md` §3–4, boards Checkout-payer-mobile and Paiement
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first (`normalise` table, no double collection, only the job confirms)
- [x] Migration, adapter (MMGate v2 + simulated), routes, polling job, journal kinds, boundaries
- [x] Web payment screens, fr + en; OpenAPI regenerated

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) `MMGATE_API_TOKEN` of the « binah-api » user and `PAYMENT_PROVIDER=mmgate` on the API host; `MMGATE_BASE_URL` if MMGate changes it.
- [ ] (before: deploy) One real payment with real money through MMGate (small amount, MTN): the request on the phone, « C'est payé », the shop's parcel list. The code has only ever run against the simulated provider.
- [ ] (before: later) Drop the story's throwaway databases `binah_s0801_test` and `binah_s0801_browser`.

## Result

- API: `apps/api/src/payments` (provider layer, `POST /v1/orders/{ref}/payments`, `GET …/payments/current`, the polling job), migration `20261218300000_payments`, journal kinds and labels, boundaries in dependency-cruiser, OpenAPI and client regenerated.
- Web: « Payer » on the order page, « Payer avec », `/orders/{ref}/pay`, fr and en.
- Targeted runs, no full verify: API payments unit and boot specs green; e2e `payments`, `mark-paid`, `migrations/payments` 24 passed on the private database; web suite 1695 passed (119 files); typecheck of api and web, `pnpm run lint` (tokens, messages, native elements, `api:check`) green.
- Browser check (`cdt`, `binah-serve`, own database, simulated provider, the real 5 s job):
  - 390 px `/fr`: order page, « Payer avec » drawer, « Confirmez sur votre téléphone », « C'est payé » confirmed by the job; « Vérification en cours », no horizontal overflow;
  - 1440 px `/en`: dialog, waiting page with the phone, refusal (…3) and its « Try again », timeout (…9) → « Checking your payment », « Follow the payment » back on the order page;
  - unknown order → 404; order never asked to pay → back to its page; no console error.
  - Not looked at: `/en` at 390 px and `/fr` at 1440 px; the 3-minute limit (tested with a fake clock only).
- Found, not caused here: `seed:demo` stops at its book requests (`prisma.bookRequest.create()` is refused, `prisma/seed-demo.ts:1325`); the readers' requests are not seeded on a new database. Not fixed.

### Rollback Notes

Revert the story's commits, then `prisma/rollbacks/20261218300000_payments.down.sql` (drops both tables and their enums; orders are untouched, proved by `test/migrations/payments.e2e-spec.ts`). With real payments in the tables, export them first: they are the only record of the IDOPERs.
