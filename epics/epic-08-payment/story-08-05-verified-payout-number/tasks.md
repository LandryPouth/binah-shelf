# Tasks — Story 08-05

## Status: in-progress

## Pre-Implementation

- [x] 08-01 landed; read spec.md, plan.md, study §4.3, epic 03's phone verification
- [x] `ai-flow harness preflight --story` (STRICT; it said STANDARD before the diff held the migrations)

## Implementation

- [x] Failing tests first (masking, 72 h, mismatch)
- [x] Model, holder check, code reuse, change flow, journal, owner row
- [x] Seller settings screens, fr + en; OpenAPI regenerated

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) `MMGATE_V1_USER` and `MMGATE_V1_PASSWORD` of the « binah-api » MMGate user on the API host (never the owner's admin login): the API refuses to start in production without them.
- [ ] (before: deploy) Get MMGate v1's exact paths and answers for `INSERIDENTITE` / `VERIFIDENTITE` and our partner code, then fill `MMGATE_IDENTITY_CONTRACT` (`payments/provider/holder-names.ts`): until then no holder is read, so no shop number is ever verified and nobody can be paid.
- [ ] (before: deploy) Submit the Meta template `payout_number_changing` (params: shop, date, link) and set `WHATSAPP_TEMPLATE_PAYOUT_NUMBER_CHANGING`: the WhatsApp variables are all-or-none, so the API with WhatsApp configured refuses to start without it.
- [ ] (before: deploy) Legal review of the new processing: the shop's payout number and the holder's name (register and processors updated; the public privacy page was not changed).

## Result

Built: `PayoutNumber` in `payments` (code on the new number, holder read, shop's « Oui » or the
admin's decision, 72 h for a change on the database clock), seller « Réglages › Versements », the
guichet's « Versements » rows, notices, journal, account deletion, `payoutNumberReady(db, storeId)`
exported from `payments/public` for 08-06. No payout is sent; MMGate and Meta were never called.

Also touched, outside the story's own files: `.dependency-cruiser.cjs` (the new e2e may stand in
for the WhatsApp senders, as the order-tracking one does), `CRON_LOCK` 16, a notification kind sent
to an address other than the account's verified number, a `context` on `PhoneVerification`, the
account-emails e2e (stands in for `HOLDER_NAMES` in production mode, as for `PAYMENT_PROVIDER`).

Tested: see « Acceptance Traceability » in plan.md. The web tests were written after their
components; the API rules' e2e was seen failing before the code (14 of 14). Run on 31/12, targeted:
API unit 1692/1692 then `src/payments` 281/281 after the last change; 19 affected e2e files (270
passed, 1 skipped, one boot failure fixed and rerun with the payout files, 18/18); web 2142/2143 then
the one failure fixed (37/37 on the three files); typecheck, lint, lint:deps, launch checklist.

Left open:

- The real holder check sends nothing: MMGate v1's contract is not in this repo (see Human to-do).
- Browser check at 390 and 1440 px, `/fr` and `/en`, and the one `ai-flow verify` at close.
- `payoutNumberReady` says nothing of the shop's status (suspended, unapproved): 08-06 reads it in
  its own payout transaction and decides.
- A deleted owner's numbers are masked and cancelled: money still owed to that shop is for 08-06 /
  08-09.
- The onboarding's « soon.payouts » sentence still announces the payout settings as to come.

### Rollback Notes

See plan.md, « Rollback »: the two `.down.sql` scripts, newest first, right before the reverted code
starts.
