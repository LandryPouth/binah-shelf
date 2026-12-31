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

- [ ] (before: next-story) Decide whether a shop's first payout number should wait 72 h like a change does: today it is paid at once, so a thief with the password and a SIM in the owner's recorded name is paid on a first number before anyone can react.
- [ ] (before: deploy) `MMGATE_V1_USER` and `MMGATE_V1_PASSWORD` of the « binah-api » MMGate user on the API host (never the owner's admin login): the API refuses to start in production without them.
- [ ] (before: deploy) Get MMGate v1's exact paths and answers for `INSERIDENTITE` / `VERIFIDENTITE` and our partner code, then fill `MMGATE_IDENTITY_CONTRACT` (`payments/provider/holder-names.ts`): until then no holder is read, so no shop number is ever verified and nobody can be paid. Then check the masking again against those real paths (AC4: `holder-names.spec.ts`, `holder-names.sentry.spec.ts`): today it is proven for the route shape of the study only, and the password travels in the URL.
- [ ] (before: deploy) Submit the Meta template `payout_number_changing` (params: shop, date, link) and set `WHATSAPP_TEMPLATE_PAYOUT_NUMBER_CHANGING`: the WhatsApp variables are all-or-none, so the API with WhatsApp configured refuses to start without it.
- [ ] (before: deploy) The payout emails say « Répondez à cet email » / « Reply to this email »: the address of `EMAIL_FROM` needs a mailbox somebody reads (or forwards), else a shop's « ce n'est pas moi » is lost.
- [ ] (before: deploy) Legal review of the new processing: the shop's payout number, the holder's name and the owner's name recorded at the shop's approval (register and processors updated; the public privacy page was not changed).
- [ ] (later) Compare « Versements » at 390 and 1440 px with board Vendeur-reglages(-mobile) (AC7): no test proves the match, and the spec’s 72 h rules already differ from the board.
- [ ] (later) The owner may ask that a number blocked at one shop goes to the desk when another shop types it: today it does only if the holder’s name does not match.

## Test Exemption

Renamed, not removed (the assertions are kept or added to, none weakened):

- `apps/web/__tests__/onboarding.test.tsx` « the first « Continuer » of step 2 creates the draft… steps 3 and 4 are « à venir » » → « …step 3 is « à venir », step 4 says when the payout number is set »: the setting exists since 08-05, the test now also asserts step 4's sentence and badge.
- `apps/api/test/payout-number.e2e-spec.ts` « AC6: … an unapproved or suspended shop reads and writes nothing, but its change may be cancelled » → « …reads but writes nothing, except cancelling its change »: the old title was false since review 1 (the shop reads), the body is unchanged.

Changed expectation: `apps/web/__tests__/admin-desk.test.tsx` « a note written before « Valider »… » and « « Demander un complément » sends the note… » now expect `ownerName` in the approval's body besides the note: the request gained that field (review 2, P3-4).

Changed helper: `apps/web/__tests__/admin-shops.test.tsx` `lists()` counts the reads of the shop list only, not the new read of the payout numbers; its expectations are unchanged.

Changed by review 3 (none weakened): the words of a block gained « pour cette boutique », so the expected strings of `payout-settings.test.tsx` (« a blocked number », « a block said by the notice ») and of the dialog in `admin-shops.test.tsx` gained them; the API's view gained `blockedNumbers`, added to the fixtures of `payout-settings.test.tsx` and `seller-suspended.test.tsx` and to AC1's exact shape; `payout-number.e2e-spec.ts::08-06’s read waits for a write` reads inside a transaction, the bare client being refused now, with the same assertions.

Changed by review 4 (a rule changed, not a weakening): `payout-number.e2e-spec.ts::R3 P2-1` expected no block after another number was confirmed and now expects both (the new rule of `blockedNumbers`; « confirmed again » is covered by `::R4 P2-1`), its title says so; `::R3 P3-9` expected 429 for the shop’s own dropped number past the ceiling and now expects its 409.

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

Review round 1 (31/12), after `origin/develop` (08-03) was merged in: the 14 findings are fixed, one
line each under « Review findings » in plan.md. Seen failing first: the API e2e on the old code (9
red), the web tests on the old screens (13 red), then `P1-1a`, `P1-1b`, `P3-3`, the recorded name at
approval and the closed-check report by removing their code (6 red). Green after the fixes: 11 e2e
files together, 163/163 (payout number and its migration, shop review, shops, account and its
deletion, journal, phone verification); API unit 1176/1176 (`src/payments`, `shops`, `identity`,
`phone-verification`, `common`, legal register); web 65/65 on the four touched files; typecheck,
lint, lint:deps, api:check, message, token and native-element checks. The migration e2e ran from a
temporary copy without its `DROP DATABASE` lines. No full suite, no verify.

Review round 2 (31/12), then `origin/develop` (15-11, 15-13, 15-15) merged in: the 12 findings are
fixed, one line each under « Review findings » in plan.md. Added: « Bloquer le numéro » under a
shop's row in « Toutes les boutiques » (`PAYOUT_NUMBER_BLOCKED`), the cancel's own limit, a 7-day
expiry of the holder's question, `ownerName` sent with a shop's approval. Seen failing first: the
API e2e on the old code (9 red); the five lock and status rules by removing each. After the merge:
15 e2e files 220/220 (both payout files among them, the migration one run as written), API unit
1243/1243 (`payments`, `common`, `admin`, `shops`, `identity`, `phone-verification`,
`notifications`), web 195/195 on 10 touched or neighbouring files, typecheck, lint, lint:deps,
launch checklist. No full suite, no verify. In a browser (dev servers, own database, simulated
provider): the admin's row, dialog and block at 390 and 1440 px, `/fr` and `/en`, and the seller's
« Versements » at 390 px in both, in four states (a change waiting, the change blocked, the old
number blocked, both blocked); no sideways scroll, no console error. « Versements » at 1440 px was
not looked at.

Review round 3 (31/12), then `origin/develop` (08-12 and the rates page) merged in: the 2 P2 and
9 P3 are fixed, ticked with their tests under « Review findings » in plan.md. Seen failing first:
the API e2e on the old code (6 red), the web tests on the old screens (11 red); then `FOR SHARE OF
s`, the block's `promoteDue`, the `isBlocked` rule and the email's no-break space by removing each
(5 red). The three unmerged migrations are now 20261231211000, 211100 and 211200. After the merge:
13 e2e files 269/269 (the migration one from a temporary copy without its `DROP DATABASE` lines),
API unit 1205/1205, web 230/230 on 11 files, typecheck, lint, lint:deps, launch checklist. No full
suite, no verify. In a browser (dev servers, own database): « Versements » in the three blocked
cases at 390 and 1440 px, `/fr` and `/en`, and the suspended shop's admin row (390 px in fr, 1440 px
in en); no sideways scroll, no console error. Spec: AC1, 2, 3, 5 and 6 ticked; AC4 waits for MMGate
v1's contract and AC7 has no test of the board match.

Review round 4 (01/01/2027): the P2 and 4 P3 are fixed, ticked with their tests under « Review
findings » in plan.md; `payoutNumberReady`, its locks and the rules of the paid number did not
change. Seen failing first: the six `R4` e2e on the previous service (the two older-block ones and
the limit again after their test data was corrected), the two changed `R3` cases, the three web
cases on the old screens. Run after: the payout, shop review and account-emails e2e 78/78, API unit
290/290 (`src/payments`), web 81/81 on 4 files, typecheck, lint, lint:deps (the lint run includes
api:check and the script checks), launch checklist. In a browser (dev servers, own database,
simulated provider): an approved shop with an older block, and a suspended shop with a change
waiting (page, cancel dialog, home notice), at 390 and 1440 px in `/fr` and `/en`; no sideways
scroll, no console error.

Left open:

- The real holder check sends nothing: MMGate v1's contract is not in this repo (see Human to-do).
- The one `ai-flow verify` at close.
- A deleted owner's numbers are masked and cancelled: money still owed to that shop is for 08-06 /
  08-09.
- A first number is still active at once: whether it should wait 72 h is in Human to-do.
- The recorded name never changes: an owner who is renamed for good goes to the admin at each new
  number.
- The onboarding's delivery step still says « À venir » (not this story).

### Rollback Notes

See plan.md, « Rollback »: the three `.down.sql` scripts, newest first, right before the reverted code
starts.
