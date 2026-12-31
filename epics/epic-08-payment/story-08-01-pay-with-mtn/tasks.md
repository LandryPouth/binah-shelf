# Tasks — Story 08-01

## Status: done

## Pre-Implementation

- [x] Epic 07 and 09-01 landed (`ai-flow status`); read spec.md, plan.md, `docs/plans/payment-mmgate.md` §3–4, boards Checkout-payer-mobile and Paiement
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first (`normalise` table, no double collection, only the job confirms)
- [x] Migration, adapter (MMGate v2 + simulated), routes, polling job, journal kinds, boundaries
- [x] Web payment screens, fr + en; OpenAPI regenerated

## Validation

- [x] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) Do not open payment to readers in production before refunds (08-07) and the review queue of unknown operations (08-09) are live: until then, money received for an ended order, or an operation nobody can read, is only settled by hand.
- [ ] (before: deploy) Send MMGate the questions of `docs/plans/payment-mmgate.md` §7, this story's 11 to 13 included (`ETAT 201`, `500` / `501`, an IDOPER beside an error code): 08-01 takes the careful reading until they answer.
- [ ] (before: deploy) `MMGATE_API_TOKEN` of the « binah-api » user and `PAYMENT_PROVIDER=mmgate` on the API host; `MMGATE_BASE_URL` if MMGate changes it.
- [ ] (before: deploy) Migrate the production database: release `develop` → `main`, then *Manual Deploy* of `binah-api`, whose pre-deploy runs `prisma migrate deploy` (here `20261218300000_payments`; docs/deployment.md, « Une migration »).
- [ ] (before: deploy) Before opening, one real payment with real money through MMGate (small amount, MTN, the user ceiling raised first, study §8): the request on the phone, « C'est payé », the shop's parcel list. The code has only ever run against the simulated provider.
- [ ] (before: deploy) Confirm the assumptions of plan.md « Decisions », among them: Orange numbers refused until 08-02, 5 requests an hour to one number (3 from one account), no payment with less than 2 minutes of hold, no cancel while a payment is open.
- [ ] (before: deploy) Before payment opens: update the published terms of use and sale and the privacy policy, fr and en, in one change (today « Paiement : à venir »; to add: the paying number, how long it is kept, MMGate as a provider; and in `legal.terms.sections.payment`, which still says Binah Shelf takes a commission on the price of the books: since 08-03 the reader pays a service fee and the shop receives its whole price). Have a lawyer read them, and raise `TERMS_VERSION`: the published terms promise a new number for any change, and every account then accepts again (`docs/deployment.md`, « Changer les conditions »).
- [ ] (before: later) Drop the story's throwaway databases `binah_s0801_test` and `binah_s0801_browser`.

## Result

- API: `apps/api/src/payments` (provider layer, `POST /v1/orders/{ref}/payments`, `GET …/payments/current`, the polling job), migration `20261218300000_payments`, journal kinds and labels, boundaries in dependency-cruiser, OpenAPI and client regenerated.
- Web: « Payer » on the order page, « Payer avec », `/orders/{ref}/pay`, fr and en.
- Targeted runs, no full verify: API payments unit and boot specs green; e2e `payments`, `mark-paid`, `migrations/payments` 24 passed on the private database; web suite 1695 passed (119 files); typecheck of api and web, `pnpm run lint` (tokens, messages, native elements, `api:check`) green.
- Browser check (`cdt`, `binah-serve`, own database, simulated provider, the real 5 s job):
  - 390 px `/fr`: order page, « Payer avec » drawer, « Confirmez sur votre téléphone », « C'est payé » confirmed by the job; « Vérification en cours », no horizontal overflow;
  - 1440 px `/en`: dialog, waiting page with the phone, refusal (…3) and its « Try again », timeout (…9) → « Checking your payment », « Follow the payment » back on the order page;
  - unknown order → 404; order never asked to pay → back to its page; no console error.
  - Not looked at: the 3-minute limit (tested with a fake clock only).
- Review round 1 fixed (5 P2, 12 P3). Targeted runs: API unit (`payments`, `common`, `orders`, `admin`) 892 passed; the web files touched and typecheck, lint, `lint:deps`, `api:check` green; e2e `payments` 29 passed.
- Browser check of round 1 (same setup, new schema):
  - 390 px `/en`: order page, « Pay with » drawer, waiting page, refusal (…3), « Try again », then « It's paid »; the ended order with money owed back;
  - 1440 px `/fr`: dialog, waiting page, « C'est payé »; timeout (…9) → order page with « Suivre le paiement », no cancel (the cancel route answers 409); once the hold ended, « Ne validez plus la demande »; once the job read the money (the operation given a simulated reference by hand), « Paiement reçu, à vous rembourser »;
  - no horizontal overflow, no console error.
- Review round 2 fixed (1 P2, 16 P3). Targeted runs: API unit (`payments`, `orders`, `common`) 898 passed; e2e `payments`, `mark-paid`, `shop-suspension` 59 passed; six web files 92 passed; typecheck of api and web, lint, `lint:deps`, `api:check` green. No browser pass on the changed sentences.
- Review round 3 fixed (2 P2, 11 P3). Each code fix has a test seen failing first (13 API unit, 17 web, 4 e2e, 1 shared). Targeted runs: API unit (`common`, `payments`, `orders`) 913 passed; e2e `payments`, `mark-paid` 51 passed on `binah_s0801_test`; 13 web files 214 passed; `packages/shared` phone 3 passed; typecheck, lint with `api:check`, `lint:deps` green.
- Browser check of round 3 (`binah_s0801_browser`, demo reader, simulated provider, the real 5 s job), `/fr` at 390 px and `/en` at 1440 px, each state in both:
  - an Orange number on the order is not prefilled; typed, it is refused under the field, nothing sent;
  - the number limit (4th request in an hour): the toast says another number, or order again later;
  - timeout (…9): « Vérification en cours », and on the order « S’il est refusé, vous pourrez réessayer… »;
  - the reservation ended by hand in the database: status « Vérification en cours », « Ne validez plus la demande », timeline « Réservation terminée : livres remis en rayon »; the list says the same;
  - the operation given a simulated reference by hand, read by the job: « Paiement reçu », « à vous rembourser », on both pages;
  - `/fr/help`: « MTN MoMo, sur votre téléphone ». No horizontal overflow.
  - Not looked at: the account and dispute texts (unit test on the messages only).
- Found, not caused here: `seed:demo` stops at its book requests (`prisma.bookRequest.create()` is refused, `prisma/seed-demo.ts:1325`); the readers' requests are not seeded on a new database. Not fixed.
- Review round 4: PASS, 0 P0/P1/P2, 5 P3, all handled (plan.md). The two code fixes (lost review alert, Orange's 64) and the refusal notice have tests seen failing first. Targeted runs: API unit (`common`, `payments`) 824 passed; e2e `payments`, `mark-paid` 52 passed; web 54 passed; `packages/shared` phone 3 passed.
- `origin/develop` merged (48 commits): journal kinds, `audit.ts` and docs/deployment.md keep both sides; Prisma client, `openapi.json` and the client regenerated. Targeted runs after it: API unit (`common`, `payments`, `admin`) 832 passed, e2e `payments`, `mark-paid`, `migrations/payments` 53 passed, web config tests with `CI=true` 13 passed, typecheck green. Two dispute sentences of 09-05 reworded (plan.md Decisions).
- Closure, 30-31/12: `origin/develop` merged again (#161, #167), no conflict. First full verify red on one file: `test/identity/account-emails-logs.e2e-spec.ts` boots the API in production mode, which refuses the simulated provider; the test now replaces the provider (commit f63d0da9), never reaching MMGate. Full verify then green on f63d0da9 (`.coding-flow/runs/2026-12-30T21-36-44-885Z-verify.json`). `develop` has gained #168 to #170 since, no conflict (`git merge-tree`); the merged result is left to the PR's CI.
- 31/12, after the PR's CI: 13-03's register guard was red, so both payment tables are marked `/// @personal` and named in the register (87808f6d, `origin/develop` #168 to #170 merged). The full verify was then red on the token test's 20 s limit: its readers are now made in parallel, limit unchanged, and two tests use new operation ids at each run (d11bc9fd). Full verify green on d11bc9fd (`.coding-flow/runs/2026-12-31T02-37-54-543Z-verify.json`).

### Rollback Notes

Revert the story's commits, then `prisma/rollbacks/20261218300000_payments.down.sql` (drops both tables and their enums; orders are untouched, proved by `test/migrations/payments.e2e-spec.ts`). With real payments in the tables, export them first: they are the only record of the IDOPERs.

## Test Exemption

Renamed or reworded with the behaviour they describe, none removed:
- `apps/web/__tests__/help-page.test.tsx` « the FAQ says « bientôt » for what a later epic brings: payment; the 4-digit code (story 09-01) and the dispute (story 09-04) are here » → « …for what a later story brings: Orange Money; paying with MTN (story 08-01)… are here »: payment by MTN exists now, so the FAQ must explain it.
- `apps/web/__tests__/checkout.test.tsx` « the order page after « Payer »: « Commande créée · paiement à venir », the mode, its fee and the address » → « …« Commande créée »… »: « Payer » stands right below.
- `apps/web/__tests__/orders.test.tsx` and `order-timeline.test.tsx`: the expired order's words, « Réservation terminée » (plan.md Decisions, round 3).
- `apps/web/__tests__/disputes.test.tsx` (09-05): the decided dispute's sentence, « Tout remboursement décidé est dû au lecteur » (plan.md Decisions, round 4).
- `apps/api/src/payments/provider/normalise.spec.ts` « 600 with an IDOPER »: a duplicate, no longer followed (round 3).
