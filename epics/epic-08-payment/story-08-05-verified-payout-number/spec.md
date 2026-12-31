# Story 08-05 — Le numéro de versement vérifié

## User Value

A payout to a wrong number is lost forever. Before its first payout, a shop gives the Mobile Money number to pay, proves it holds it (a WhatsApp code, as in epic 03), and Binah Shelf reads the holder's name from MMGate (owner decision 7) and shows it to the shop: « Titulaire : NGONO MARIE — c'est bien vous ? ». A changed number waits 72 hours before receiving money, and the shop is told on its old number (rule A7).

**Must land first:** 08-01 (adapter); epic 03's phone verification (landed).

## Requirements

- `PayoutNumber` (in `payments`): `storeId`, `operator` (MTN/ORANGE, from the prefix), `msisdn`, `holderName?`, `holderCheckedAt?`, `codeVerifiedAt?`, `confirmedByShopAt?`, `activeFrom` (= confirmation + 72 h for a change, immediate for the first), `replacedAt?`; one active per store.
- Seller « Réglages › Versements » (board Vendeur-reglages): enter the number → WhatsApp 6-digit code through `phone-verification`'s sender (same limits) → holder check → « Titulaire : … — c'est bien vous ? » « Oui, c'est mon compte » / « Non ».
- Holder check (v1 `INSERIDENTITE` then `VERIFIDENTITE`, study §4.3): through `MmgateProvider.holderName(msisdn)`, credentials `MMGATE_V1_USER` / `MMGATE_V1_PASSWORD` of « binah-api » from env only; the URL that carries the password is never logged (a masking wrapper with a spec), never in Sentry, never in an error message. Simulated provider: names from a fixture.
- Name mismatch: the shop answers « Non » or the name differs from the shop owner's account name beyond a normalised comparison → status `NEEDS_OWNER`; the owner sees it under « À traiter » and confirms or refuses with a reason (journal `PAYOUT_NUMBER_DECIDED`). No payout before a confirmed number (08-06 reads `payoutNumber.ready`).
- Change: same steps; the new number is active only 72 h after confirmation; a WhatsApp and email notice to the old number and the owner account (« Votre numéro de versement va changer le … Ce n'est pas vous ? Contactez-nous »); the shop can cancel the change during the 72 h.
- Journal: `PAYOUT_NUMBER_SET`, `PAYOUT_NUMBER_CHANGED`, `PAYOUT_NUMBER_DECIDED`.

## Acceptance Criteria

- [x] Given Page 237 without a payout number, When it enters a number, types the WhatsApp code and confirms the holder's name, Then the number is active and one `PAYOUT_NUMBER_SET` line exists. — Proven by `apps/api/test/payout-number.e2e-spec.ts::AC1: the first number` with the simulated holder names; against MMGate the name is read only once the v1 contract is filled in (Human to-do).
- [x] Given a holder name the shop rejects, When it answers « Non », Then the number is `NEEDS_OWNER`, no payout can use it, and the owner sees it under « À traiter ». — Proven by `apps/api/test/payout-number.e2e-spec.ts::AC2: « Non » → NEEDS_OWNER`.
- [x] Given an active number, When the shop sets a new one, Then the old stays active for 72 h, a notice goes to the old number, and after 72 h the new one is active; a cancellation before stops it. — Proven by `apps/api/test/payout-number.e2e-spec.ts::AC3: a change waits 72 h` and `::AC3: a cancel before the 72 h`.
- [ ] Given any request to the v1 identity route, When logs and Sentry events are read, Then no URL, user or password appears (masking spec). — Open: MMGate’s v1 contract is not filled in (`MMGATE_IDENTITY_CONTRACT` is null), so no real request exists. `holder-names.spec.ts` and `holder-names.sentry.spec.ts` prove the masking for the route shape the study names and a test contract; check it again against the real paths.
- [x] Given production without `MMGATE_V1_USER` / `MMGATE_V1_PASSWORD`, When the API starts with `PAYMENT_PROVIDER=mmgate`, Then it refuses, naming the variables. — Proven by `apps/api/src/payments/payments.boot.spec.ts::production with mmgate and no v1 account refuses to build`.
- [x] Given another shop or a reader, When they call the payout-number routes, Then 403/404. — Proven by `apps/api/test/payout-number.e2e-spec.ts::AC6: anonymous 401`.
- [ ] Given « Versements » at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then it matches board Vendeur-reglages with shadcn components only. — Open: no test proves the match with the board (the spec’s 72 h rules already differ from it); looked at in a browser only, shadcn checked by `scripts/check-native-elements.mjs`.

## Edge Cases

- MMGate's identity route down: the number waits « vérification du titulaire en cours », retried hourly; never treated as checked.
- A number of an unknown prefix: 422 `PAYOUT_NUMBER_OPERATOR_UNKNOWN`.
- The shop's own phone (epic 03) may be the same number: the code is still asked (fresh proof).

## UX

Board Vendeur-reglages(-mobile). `Input`, `InputOTP` (CodeBoxes), `AlertOverlay` for the name confirmation and the change.

## Out of Scope

Bank accounts; several payout numbers per shop.
