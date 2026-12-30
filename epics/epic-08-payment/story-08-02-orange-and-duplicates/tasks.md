# Tasks — Story 08-02

## Status: in-progress

## Pre-Implementation

- [x] 08-01 branch taken as the base (not landed yet); read spec.md, plan.md, study §4.1 (Orange) and §7 (questions 9, 14 to 18), 08-01's Decisions
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing tests first: the code's table, consent, one operation only, the time left
- [ ] `dial-code.ts`, `normalise`, simulated Orange scripts
- [ ] Migration and its `.down.sql`; the code written, then erased
- [ ] `pay`, `begin`, `current`, DTO, error codes; OpenAPI regenerated
- [ ] « Payer avec » sheet: the operator follows the number, notice and checkbox
- [ ] The four Orange screens (`ASKING`, `OPEN`, `OVER`, `NONE`), fr + en
- [ ] Every text of plan.md « Words that become false », fr + en

## Validation

- [ ] Commands green via `heavy` (one verify at close)
- [ ] Browser 390/1440, fr/en, through `binah-heavy binah-serve` and `cdt`: the sheet, …0 to « C'est payé », …4 past the 3 minutes, …5, an order that ended

## Human to-do

- [ ] (before: deploy) A real Orange payment, about 100 F, on an iPhone and on an Android, before opening Orange to readers. On each: the code shown is the one to dial; « Composer » fills the keypad on Android; whether the iPhone would have dialed a link; « C'est payé » and after how long.
- [ ] (before: deploy) In the same session: leave one code undialed (does MMGate ever answer 403, and when?), dial one after 3 minutes, dial one from another SIM. Write the raw answer's fields, without the number, in the study.
- [ ] (before: deploy) Send MMGate questions 14 to 18 of `docs/plans/payment-mmgate.md` §7, and question 9 (is our account in passive Orange mode?).
- [ ] (before: deploy) As 08-01 says: payment stays closed to readers until refunds (08-07) and the review queue (08-09) are live; and until 08-11, or a refused payment can hardly be retried with the same number.

## Result

### Rollback Notes
