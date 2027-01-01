# Tasks — Story 08-02

## Status: done

## Pre-Implementation

- [x] 08-01 branch taken as the base (not landed yet); read spec.md, plan.md, study §4.1 (Orange) and §7 (questions 9, 14 to 18), 08-01's Decisions
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first: the code's table, consent, one operation only, the time left
- [x] `dial-code.ts`, `normalise`, simulated Orange scripts
- [x] Migration and its `.down.sql`; the code written, then erased
- [x] `pay`, `begin`, `current`, DTO, error codes; OpenAPI regenerated
- [x] « Payer avec » sheet: the operator follows the number, notice and checkbox
- [x] The four Orange screens (`ASKING`, `OPEN`, `OVER`, `NONE`), fr + en
- [x] Every text of plan.md « Words that become false », fr + en

## Validation

- [x] Commands green via `heavy` (one verify at close)
- [x] Browser 390/1440, fr/en, through `binah-heavy binah-serve` and `cdt`: the sheet, …0 to « C'est payé », …4 past the 3 minutes, …5, an order that ended (evidence under criterion 11 of spec.md)

## Human to-do

- [ ] (before: later) Drop the story’s throwaway databases `binah_s0802_test` and `binah_s0802_browser`.
- [ ] (before: deploy) Open the payment screens once on a production build with the policy enforced (`CSP_ENFORCE=true`): `next dev` sends none and `test:e2e:csp` visits no payment page.
- [ ] (before: deploy) A real Orange payment, about 100 F, on an iPhone and on an Android, before opening Orange to readers. On each: the code shown is the one to dial; « Composer » fills the keypad on Android; whether the iPhone would have dialed a link; « C'est payé » and after how long.
- [ ] (before: deploy) In the same session: leave one code undialed (does MMGate ever answer 403, and when?), dial one after 3 minutes, dial one from another SIM. Write the raw answer's fields, without the number, in the study, and note:
  - the code's prefix (if it is always `#150*`, narrow the rule of `dial-code.ts`: today `*21*…#` would still pass);
  - what `MODE_ORANGE` says, and whether it comes on MTN answers (we count it without a code only when it is `CLIENT_INITIE`);
  - the shape of `CLIENT_VALIDATION_SEC` (unreadable = no code shown).
- [ ] (before: deploy) In the same session, pay once with too little balance and once with a wrong PIN: does MMGate answer 403, and what does the page then say? Expected: on 403 « Le paiement n’est pas passé. … Rien n’a été débité. » with « Réessayer »; with no 403, the code until 0:00, then « Le temps pour composer le code est passé. » and nothing to retry before the reservation ends.
- [ ] (before: deploy) Send MMGate questions 14 to 18 of `docs/plans/payment-mmgate.md` §7, and question 9 (is our account in passive Orange mode?).
- [ ] (before: deploy) As 08-01 says: payment stays closed to readers until refunds (08-07) and the review queue (08-17) are live; and until 08-11, or a refused payment can hardly be retried with the same number.

## Result

Orange Money is paid through the passive mode on the simulated provider: consent box, operator taken from the number, the code and its countdown on the payment page, the code erased once the operation is final or goes to review. The real MMGate was never called.

Targeted runs, on `binah_s0802_test` for the e2e:
- API e2e, `payments-orange`, `payments`, both migration specs, `mark-paid`, `shop-suspension`: 6 files, 87 tests passed.
- API unit, `src/payments`: 179 passed. Web: 17 files, 227 passed.
- Seen failing first: 10 unit tests (`dial-code`, `normalise`), 23 of 23 e2e (`payments-orange` and its migration spec), 17 of 19 (`payment-orange.test.tsx`).
- API and web typecheck, lint (only warnings that were already there), `check-messages`, `check-tokens`, `check-native-elements`, `lint:deps`, `api:check` (no breaking change): green.

Review round 1 (1 P2, 17 P3): all fixed, none refused. Targeted runs after it:
- API unit, `src/payments`: 191 passed. API e2e on `binah_s0802_test` (`payments-orange`, `payments`, `migrations/payments-orange`, `mark-paid`): 75 passed.
- Web: 60 test files, 902 passed.
- Seen failing first: 13 unit rows (P2-1, P3-2 to P3-4), 16 web tests (P3-1, P3-5, P3-7 among them).
- API and web typecheck, lint of the touched files, `check-messages`, `check-tokens`, `check-native-elements`, `lint:deps`, `api:check`: green.

Browser check, beyond criterion 11:
- Same code and the right time after a reload and in a second tab; no code in the HTML nor the RSC payload of the order and payment pages; « Composer » only with an Android user agent, `tel:%23150*47*000000%23`.
- …3: refused, « Réessayer », the box unticked, a new code. …4: the code gone at 0:00, no retry, right words after 5 minutes, the open page switched by itself once the reservation ended.
- Offline on the code screen: code and countdown stay. 3 min 30 s of reservation left: « La réservation de vos livres se termine trop tôt pour payer. »
- The API log holds neither a code nor a paying number; the two `PROVIDER_DIAL_CODE_UNUSABLE` alerts are the …5 payments.
- Not seen in a real browser: the 30 s reads after 5 minutes (the switch came before the slow ones began; `payment-orange.test.tsx` covers them), « Copier le code » itself (tests only), a real phone.

Closure, 31/12:
- Merged the 08-01 branch (87808f6d with develop f3225d26, then d11bc9fd). Message files: both sides kept, no key lost. The « Paiements » row of the personal data register now names the Orange code.
- Browser check again, on the simulated provider: MTN paid (…0), MTN refused (…3) and Orange paid (…0), each at 390 and 1440 px in /fr and /en, 12 flows ending as expected; no console error, no horizontal overflow, no resource from another origin. One run lost its tab (the agents’ browser is shared) and passed when run again.
- Content-Security-Policy: `next dev` sends none, so the check added the production policy to each loaded page without `default-src` and `script-src` (development needs `eval`): no violation. The enforced script rule was not tried on these screens (to-do above).
- Closing verify green on 30872e9f (`.coding-flow/runs/2026-12-31T03-01-07-636Z-verify.json`, about 23 minutes; web 133 files, 2016 tests). `origin/develop` 259ad0fe (PR #171) merged afterwards: 08-01’s closing records only, no code.
- Review captured: round 2, PASS. Its reviewer read up to 9254e07a; the answers to its findings, the two merges of the 08-01 branch and the register row came after and had no second reader.

### Rollback Notes

Revert the story's commits, then `apps/api/prisma/rollbacks/20261230000000_orange_dial_code.down.sql` (two nullable columns; operations stay and are followed by their IDOPER, proved by `test/migrations/payments-orange.e2e-spec.ts`). No configuration and no new environment variable.

## Test Exemption

Tests of 08-01 changed with the behaviour they describe, none weakened:
- `apps/api/test/payments.e2e-spec.ts`: Orange without consent answers `PAYMENT_CONSENT_REQUIRED` instead of `PAYMENT_OPERATOR_UNAVAILABLE`; the payment answer gained `dial: null`.
- `apps/api/src/payments/provider/normalise.spec.ts` « Orange passive mode is still inserted »: the row now also reads the code, the amount and the seconds.
- `apps/web/__tests__/payment.test.tsx`: the two tests that refused an Orange number under the field are replaced (Orange is paid: `payment-orange.test.tsx`; an unknown number still goes); « bientôt » gone; the new words of « unsure », of a refusal and of an ended order.
- `apps/web/__tests__/order-page-payment.test.tsx`: « Ne payez pas de nouveau » is now followed by what to do without a PIN.
- `apps/web/__tests__/help-page.test.tsx`: the FAQ explains Orange instead of « bientôt ».

The titles of 08-01 that a scan of this diff finds removed or changed, each with its reason:

| File | Test (title at the base) | Reason |
|---|---|---|
| `apps/api/test/payments.e2e-spec.ts` | « a number known to be Orange’s: 422 before anything is written or sent; one we do not know still goes » | renamed: Orange is paid now; the 422 is the missing consent |
| `apps/api/test/payments.e2e-spec.ts` | « refused before anything is sent: Orange, a bad number, an amount or a status from the client, an ended order » | renamed: « Orange » reads « Orange without consent » |
| `apps/api/src/payments/provider/normalise.spec.ts` | « collection: Orange passive mode is still inserted » | same title; the expected answer gained the code, the amount and the seconds |
| `apps/web/__tests__/help-page.test.tsx` | « the FAQ says « bientôt » for what a later story brings: Orange Money; paying with MTN (story 08-01), the 4-digit code (09-01) and the dispute (09-04) are here » | renamed: the FAQ explains Orange |
| `apps/web/__tests__/payment.test.tsx` | « opens « Payer avec »: MTN chosen, Orange « bientôt », the order's number; sends no amount, then the payment's page » | renamed: « bientôt » is gone |
| `apps/web/__tests__/payment.test.tsx` | « %s, an Orange number: said under the field, nothing sent; an unknown one still goes » | void in part: an Orange number is paid (`payment-orange.test.tsx`); the unknown number stays, as « an unknown number goes as the radio says » |
| `apps/web/__tests__/payment.test.tsx` | « an Orange number on the order is not proposed for MTN, and says so in English on /en » | void in part: it is prefilled and selects Orange; the English sheet is `payment-orange.test.tsx` « criterion 10: the sheet… (/en) » |
| `apps/web/__tests__/payment.test.tsx` | « %s and no payment to read: it says the answer is missing and to look at the phone, never that nothing was asked » | renamed: the words are « reload before trying », the claim not to say nothing was asked is kept |

`payment.test.tsx` has 4 assertion lines fewer than at the base. Checked line by line on 31/12: the two Orange refusal tests lose 6, the test that replaces them adds 2. Nothing to restore:

| Lost assertion | Where it stands now |
|---|---|
| « C’est un numéro Orange… » under the field | behaviour removed by the spec |
| Orange number, « Payer »: nothing sent | `payment-orange.test.tsx`, criterion 1: box unticked, the form sends nothing |
| Retyping the number clears the field’s alert | `payment-orange.test.tsx` « retyping the number clears the field’s error » |
| Unknown number: one request | kept, in « an unknown number goes as the radio says » (which now reads the body too) |
| /en: an Orange number is not prefilled | reversed by the spec: criterion 1 asserts it is prefilled |
| /en: “This is an Orange number…” | behaviour removed; the /en sheet is criterion 10 |
