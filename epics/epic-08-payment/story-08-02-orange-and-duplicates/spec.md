# Story 08-02 — Payer avec Orange Money

## User Value

Most readers who do not have MTN have Orange. With Orange nothing arrives on the phone: the reader dials a code, within 3 minutes. Aïcha is told so before she asks for it, gets one code and the time left, dials it from the paying phone, and her order reads « Payée ». If she misses it, the page tells her what is true: no money left without her secret code, and when she can order again. One order never has two codes that can both be paid.

**Must land first:** 08-01.

**Split on 30/12/2026:** the 5-minute duplicate wait and « Payer quand même » are story [08-11](../story-08-11-duplicate-payments/spec.md), right after this one. The directory keeps its first name (branch and worktree).

## Requirements

- **The number says the operator.** `operatorOf(msisdn)` decides, on the web and again in the API. The `operator` of the request is read only for a number neither MTN nor Orange is known to own (62, 66, 685…). 422 `PAYMENT_OPERATOR_UNAVAILABLE` and its texts go.
- **Consent first.** `POST /v1/orders/{ref}/payments` takes `consent?: boolean`. When the operator is Orange and it is not `true`: 422 `PAYMENT_CONSENT_REQUIRED`, nothing written nor sent. In the « Payer avec » sheet, the notice and the checkbox show for Orange, and « Payer » is disabled until it is ticked.
- **The answer says what the screen shows.** `normalise('collect', …)` reads `MODE_ORANGE`, `USSD_CLIENT`, `TEL_URI`, `MONTANT_A_COMPOSER`, `CLIENT_VALIDATION_SEC`. `USSD_CLIENT` or `TEL_URI` present, or `MODE_ORANGE` = `CLIENT_INITIE`, makes it an Orange answer, whatever we sent it as; the intent's operator is then `ORANGE`.
- **A code is shown only when it is safe to dial:** one code of digits, `*` and `#` only (from `USSD_CLIENT`, else from the decoded `TEL_URI`; the two disagreeing is no code), and `MONTANT_A_COMPOSER` equal to the amount asked. Otherwise no code is shown, the owner is alerted (`PROVIDER_DIAL_CODE_UNUSABLE`), and the operation is followed like any other. `TEL_URI` itself never reaches the page.
- **Time to dial**, on the server's clock: from the operation's creation, for `CLIENT_VALIDATION_SEC` (180 s when missing, never more; a decimal is floored; a value that cannot be read, or under 1 s, gives no code), and never past 1 minute before the reservation ends. An Orange payment needs 4 minutes of reservation left (MTN: still 2), else 409 `PAYMENT_TOO_LATE`.
- **`GET …/payments/current`** gains `dial`, null unless the payment is Orange and `WAITING_PHONE`: `{ step: ASKING | OPEN | OVER | NONE, code, secondsLeft }`. `code` and `secondsLeft` are set in `OPEN` only. A reload, or a second « Payer », gives the same code and the time really left.
- **One open operation per order stays the rule** (`ProviderOperation_one_open`, unchanged). No « Relancer ». A new code is possible only once the first is refused (403) or was never sent.
- The code is personal data (it may hold a number): never logged, never in Sentry, the journal or `raw`; erased when the operation is final or goes to review.
- The simulated provider gives an Orange number a code: `402` six times then `400`; last digit …3 → `403`; …4 → `402` for ever (nobody dialed); …5 → no usable code; …6 and …9 as for MTN.

## Acceptance Criteria

- [ ] 1. Given an Orange number, When the checkbox is not ticked, Then « Payer » is disabled; and When the API is called without `consent: true`, Then 422 `PAYMENT_CONSENT_REQUIRED`, no operation is written and `collect` is not called.
- [ ] 2. Given Aïcha pays with Orange number …0, When MMGate accepts, Then `current` answers `dial.step = OPEN` with the code and at most 180 seconds; and When the job reads 400, Then the order is `PAID`, her page says « C'est payé. » and the stored code is erased.
- [ ] 3. Given an Orange number sent as `MTN` with consent, an MTN number sent as `ORANGE`, and an unknown number sent as either, When paid, Then the intent's operator is `ORANGE`, `MTN`, and the one sent; and an unknown number sent as `MTN` whose answer carries an Orange code shows the Orange screen.
- [ ] 4. Given a code asked 100 seconds ago, When she reloads the page or taps « Payer » again, Then she sees the same code and about 80 seconds, `collect` was called once, and another reader gets 404.
- [ ] 5. Given the time to dial is over with no answer, When she looks at the page, Then the API no longer gives the code, the page says not to dial it any more and what to do in each case, and offers no way to ask for a second code; and When the job then reads 400 before the reservation ends, Then the order is `PAID`.
- [ ] 6. Given a code nobody dialed (…4), When the reservation ends, Then the payment page and the order page say that without the secret code nothing was charged and that she may order these books again; Given a 403 (…3), Then she reads that nothing was charged and « Réessayer » starts a second operation.
- [ ] 7. Given an Orange answer whose code has another character, whose two codes disagree, or whose amount is missing or not the order's, When she looks at the page, Then no code is shown, the page says so, one alert exists with neither the code nor the number, and the operation is still followed.
- [ ] 8. Given 3 minutes of reservation left, When she pays with Orange, Then 409 `PAYMENT_TOO_LATE` and nothing is sent, while MTN still goes; and no code is ever `OPEN` in the last minute of a reservation.
- [ ] 9. Given the code screen, When opened on an Android phone, Then « Composer » opens a `tel:` link rebuilt from the checked code with `%23` for `#`; When opened anywhere else (iPhone, computer), Then there is no « Composer », and the code is readable and « Copier le code » copies it.
- [ ] 10. Given `/fr` and `/en`, When the Orange screens, the sheet, the help page and the refusals are read, Then none speaks of a request received or of `*126#` to someone paying with Orange, and no text says Orange is coming.
- [x] 11. Given the sheet and the four Orange screens at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then each shows what the « Screens » table of plan.md lists, with shadcn components only and no horizontal overflow.
  - Evidence (30/12/2026, `cdt` on the simulated provider, database `binah_s0802_browser`): `/fr` at 390 px showed the sheet, the code, « C’est payé. », the refusal, « no usable code », « time over », the order page before and after the reservation ended; `/en` at 1440 px the sheet, the code, « time over », « no usable code », « It’s paid. » and the ended words; the sheet also `/fr` at 1440 px and `/en` at 390 px, and at 200 % zoom (195 × 422). « Asking » and « reading » were drawn with the page's read mocked or cut, in both. No horizontal overflow (measured 0 on each), pages at least the screen's height, no « *126# » on an Orange screen, no console error but the cut request. Components from `packages/ui` (`check-native-elements`). No screenshot committed.

## Edge Cases

- Two taps, two tabs, a replay: one operation, one code (08-01's lock and index).
- `collect` times out: `UNKNOWN`, « Vérification en cours », never sent again; she got no code to dial.
- A reload while MMGate has not answered yet: `ASKING`, no claim that there is no code.
- She comes back from the dialer: the page reads the payment at once, and the time left is right even if the phone froze the page.
- She validated in the last seconds: the page keeps reading for 5 minutes, and says not to pay again.
- Orange answers with no code at all (our account may not be in passive mode, MMGate question 9): `NONE`; the text also covers a request that would arrive on the phone.
- An MTN payment whose reservation ended reads the same new sentence: without the secret code, nothing was charged.
- The shop is suspended during the 3 minutes: as for MTN in 08-01, the money is owed back and she is told. The code is not withdrawn (Decisions).
- The payment comes from another phone or SIM, or for another amount: nobody knows whether MMGate allows it (question 15). The page names the number to dial from and the exact amount.
- `600`: as 08-01 leaves it (failed, « attendez quelques minutes ») until 08-11.
- An account deleted during the payment: the number is kept, then masked, as in 08-01; the code is erased with the operation's end.

- Left by 08-01, and what this story does with it:
  - `ProviderOperation_one_open` (partial unique index) forbids a second open operation on one intent: **kept**, « Relancer » is given up;
  - `operatorOf` (shared, and its API twin) tells an Orange number: the 422 and the web's field message go, the operator follows the number.

## UX

No board draws the code screen: `Paiement` draws Orange as a request that arrives, which is not how it works. What each screen must show is in plan.md, « Screens »; layout and components are those of 08-01's payment page, without the drawn phone. `Checkbox`, `Button`, `RadioGroup`, Toast.

## Out of Scope

- The duplicate wait and « Payer quand même »: 08-11.
- A second code while the first can still be paid (« Relancer »): given up. To take up again only if MMGate says an old code can no longer be paid (question 15); an idea, no story.
- Fees (08-03); refunds (08-07); settling an operation nobody answered (08-09); Moov and Airtel.
