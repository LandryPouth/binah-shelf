# Story 08-02 — Orange Money et paiements en double

## User Value

With Orange, the reader has to dial a USSD code within 3 minutes: the page tells her before, gives her the code and a « Composer » button that fills her phone's keypad, and counts down. And when she pays the same amount from the same number twice in a few minutes, MMGate refuses it as a probable duplicate: she is asked to wait 5 minutes and to confirm, so a real second order goes through and an accidental double tap never charges twice (owner decision 10).

**Must land first:** 08-01.

## Requirements

- Orange (gap G7): « Payer avec Orange Money » enabled. Before the call: the mandatory checkbox « J'ai lu et j'accepte : je compose le code sur mon téléphone dans les 3 minutes » and the warning (MMGate's guide). `collect` answers `accepted` with `MODE_ORANGE`, `USSD_CLIENT`, `TEL_URI`, `MONTANT_A_COMPOSER`, `CLIENT_VALIDATION_SEC`: the API returns them (never the token); the page shows the amount to dial, « Composer » (`tel:` link from `TEL_URI`, validated server-side as a `tel:` URI with digits, `*`, `#` only), and a countdown from `CLIENT_VALIDATION_SEC` (180 s).
- Tracking stays `PENDING` (402) until 400; after the countdown with no 400, « Pas reçu ? Relancer » creates a **new** operation on the same intent (the old one keeps being polled until 403 or 24 h; if both succeed, the second is booked as a duplicate payment and refunded by 08-07).
- Duplicate (G3, owner decision 10): a collection answered `duplicate` (ETAT 600, `requiresConfirmDuplicate`) creates no operation; the intent records `duplicateBlockedUntil = now + 5 min`; the reader reads « Un paiement identique vient d'être demandé. Réessayez dans 5 minutes. » with a countdown; after it, « Payer quand même » with an `AlertOverlay` « Vous avez déjà payé ce montant il y a peu depuis ce numéro. Confirmer un nouveau paiement ? »; only that confirmation resends with `X-MMGate-Confirm-Duplicate: 1`. Before 5 min, the API refuses the confirmation (409 `PAYMENT_DUPLICATE_WAIT` with the time left).
- The simulated provider gains Orange's passive script (…2: 200 with `TEL_URI`, 402 for 60 s, then 400; …4: 402 then 403 after 180 s) and the duplicate (…6).
- Journal: `PAYMENT_DUPLICATE_CONFIRMED` (who, which order, the previous operation).

## Acceptance Criteria

- [ ] Given Aïcha paying with Orange, When she has not ticked the checkbox, Then « Payer » stays disabled and the API refuses a call without `consent: true`.
- [ ] Given an Orange collection accepted, When the page shows it, Then she sees the amount to dial, « Composer » opening `TEL_URI`, and a 3-minute countdown; When the simulated provider reads 400, Then the order is « Payée ».
- [ ] Given 3 minutes without confirmation, When she taps « Relancer », Then a new operation is created on the same intent, and the old one keeps being polled.
- [ ] Given an answer ETAT 600, When she pays, Then no operation is created, she sees the 5-minute wait, and a confirmation before 5 minutes answers 409 `PAYMENT_DUPLICATE_WAIT`.
- [ ] Given 5 minutes passed, When she confirms « Payer quand même », Then the call is resent with `X-MMGate-Confirm-Duplicate: 1` and one `PAYMENT_DUPLICATE_CONFIRMED` line exists; without her confirmation, nothing is ever resent.
- [ ] Given a `TEL_URI` that is not a plain `tel:` URI, When returned by the provider, Then it is refused and the page shows the code to dial by hand.
- [ ] Given the Orange and duplicate screens at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they match board Checkout-payer-mobile with shadcn components only.

## Edge Cases

- Orange on desktop: « Composer » is hidden (no dialer); the code is shown to dial on the phone.
- The countdown reaches 0 while a 400 arrives: the page reads « Payée » on its next poll; « Relancer » is never shown after success.
- The reader leaves the page during the 5-minute block: the block is stored on the intent, not in the browser.

- Left by 08-01:
  - `ProviderOperation_one_open` (partial unique index) forbids a second open operation on one intent: « Relancer » needs a migration that relaxes it, and `begin` in `payments.service.ts` must stop answering the open one;
  - `operatorOf` (shared, and its API twin) tells an Orange number: the 422 and the web's field message go once Orange is enabled, the operator following the number.

## UX

Board Checkout-payer-mobile. `Checkbox`, `Button` (« Composer »), countdown text, `AlertOverlay` (drawer on mobile).

## Out of Scope

Fees (08-03); refunding a double success (08-07); Moov and Airtel (hidden).
