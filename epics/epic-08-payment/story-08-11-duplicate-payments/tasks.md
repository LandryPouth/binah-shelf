# Tasks — Story 08-11

## Status: planned

## Pre-Implementation

- [ ] 08-02 landed and merged into this branch; read spec.md, plan.md, study §4.1 (600) and §7 (questions 8, 13 and 17), 08-01's and 08-02's Decisions
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step: write them, see them fail for the right reason, then the code. Targeted runs only: API unit `pnpm --filter @binah/api exec vitest run <file>`; API e2e through `binah-heavy`, with `--config ./vitest.config.e2e.ts <file>`; web `pnpm --filter @binah/web exec vitest run <file>`. Check the package names in each `package.json` first.

- [ ] 1. The rule. `duplicate-rule.spec.ts` (in the API's `payments`), then `duplicate-rule.ts`: the four functions of plan.md, table-driven (each row of the spec's table, just before and just after each limit; the priority; the odd `600`; `step`, `secondsLeft` rounded up, `canPayOther`)
- [ ] 2. The header. `provider/providers.spec.ts`: sent only with `confirmDuplicate: true`, only on `collect`; simulated …6 with and without it, MTN and Orange. Then `payment-provider.ts` (optional field, `collect` only), `mmgate.provider.ts`, `simulated.provider.ts`
- [ ] 3. `database-clock.ts` (move, no change; `public/index.ts` follows); `writeCollected` gives `fail` the database's time
- [ ] 4. Codes and journal: `PAYMENT_DUPLICATE_WAIT`, `PAYMENT_DUPLICATE_CONFIRM` in `error-codes.ts` and `packages/shared/src/errors.ts`; `PAYMENT_DUPLICATE_CONFIRMED` in `packages/shared/src/audit.ts` and `admin/journal-kinds.ts`
- [ ] 5. This order. `payments-duplicate.e2e-spec.ts` (in the API's `test`, own prefix, clean-up as `payments-orange.e2e-spec.ts`), criteria 2 to 5, 9, 10, 12, 13. Then `payments.dto.ts` (`confirmDuplicate`, `confirmOther` as a validated nested object, `PaymentDuplicateDto`), `begin`, `collect`, `current`, the journal line
- [ ] 6. The other order. In the same file, criteria 6 to 8, the race included. Then `paying-lock.ts` and the query. Check that the race test fails when the lock's line is removed, and note it in Result
- [ ] 7. The changed tests of `payments.e2e-spec.ts` (`## Test Exemption`); `payments.controller.ts` descriptions; `heavy pnpm generate:api`, then `pnpm api:check` (additions only)
- [ ] 8. Web, shared parts, behaviour unchanged: `orange-consent.tsx` out of `pay-order.tsx`, `use-seconds-until.tsx` out of `dial-code.tsx`; `payment.test.tsx` and `payment-orange.test.tsx` green with no assertion touched
- [ ] 9. `payment-duplicate.test.tsx` (in the web's `__tests__`), criteria 1, 9 to 11, 13, 14. Then `lib/payments.ts` (`withoutCode`, `refused.duplicate`, `payOrder`'s two fields, `paymentAfterLostAnswer`), the order page's strip, `duplicate-screen.tsx`, `confirm-payment.tsx`, `payment-view.tsx`, `pay-order.tsx`
- [ ] 10. Every text of plan.md, fr + en; `failure.reasons.DUPLICATE` deleted; `pnpm lint:tokens`

## Validation

- [ ] Commands green via `heavy` (one verify at close)
- [ ] Browser 390/1440, `/fr` and `/en`, through `binah-heavy binah-serve` and `cdt`: …6 through the real 5 minutes (Wait, Ready, Overlay, paid); Orange …6 with the box; two orders of the same total, order 1 with …9: Held, then Confirm; Closed with and without another number; Ended. Keyboard only once, at each size

## Human to-do

- [ ] (before: deploy) In the real-money session: refuse an MTN request on the phone, then pay again at once with the same number. Does MMGate answer `600`? After 5 minutes, « Payer quand même »: one charge only.
- [ ] (before: deploy) In the same session: leave an MTN request unanswered. How long can it still be approved on the phone, and does MMGate end by answering 403? If it can be approved after 10 minutes, raise `OTHER_REQUEST_LIVE_MS`.

## Result

### Rollback Notes

## Test Exemption

Tests of 08-01 and 08-02 to change with the behaviour they describe, none weakened:

| File | Test | Change and reason |
|---|---|---|
| `apps/api/test/payments.e2e-spec.ts` | « one account asks a number 3 times an hour; its owner still may » | …6 becomes a …3 number, refused by the job (`pollIn` twice) between two tries: a `600` now waits, and gives its place back. The 3 tries, the 429, the owner's request and the 4 calls stay |
| `apps/api/test/payments.e2e-spec.ts` | « …0: asked, then confirmed by the job alone: … » | the exact answer gains `duplicate: null` |
| `apps/web/__tests__/{payment,payment-orange,order-page-payment}.test.tsx` | their `payment()` fixture | gains `duplicate: null`, required by the type; no assertion changes |

Must stay as they are: « …6: a probable duplicate creates nothing: failed at once, with why »; « a retry whose answer is lost does not take the refusal before it for its own »; « one number is asked at most 5 times an hour, … » (five accounts); `providers.spec.ts` « …6: probable duplicate; …9: times out ».
