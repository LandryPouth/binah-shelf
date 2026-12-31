# Tasks — Story 08-11

## Status: done

## Pre-Implementation

- [x] 08-02 landed and merged into this branch; read spec.md, plan.md, study §4.1 (600) and §7 (questions 8, 13 and 17), 08-01's and 08-02's Decisions
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step: write them, see them fail for the right reason, then the code. Targeted runs only: API unit `pnpm --filter @binah/api exec vitest run <file>`; API e2e through `binah-heavy`, with `--config ./vitest.config.e2e.ts <file>`; web `pnpm --filter @binah/web exec vitest run <file>`. Check the package names in each `package.json` first.

- [x] 1. The rule. `duplicate-rule.spec.ts` (in the API's `payments`), then `duplicate-rule.ts`: the four functions of plan.md, table-driven (each row of the spec's table, just before and just after each limit; the priority; the odd `600`; `step`, `secondsLeft` rounded up, `canPayOther`)
- [x] 2. The header. `provider/providers.spec.ts`: sent only with `confirmDuplicate: true`, only on `collect`; simulated …6 with and without it, MTN and Orange. Then `payment-provider.ts` (optional field, `collect` only), `mmgate.provider.ts`, `simulated.provider.ts`
- [x] 3. `database-clock.ts` (move, no change; `public/index.ts` follows); `writeCollected` gives `fail` the database's time
- [x] 4. Codes and journal: `PAYMENT_DUPLICATE_WAIT`, `PAYMENT_DUPLICATE_CONFIRM` in `error-codes.ts` and `packages/shared/src/errors.ts`; `PAYMENT_DUPLICATE_CONFIRMED` in `packages/shared/src/audit.ts` and `admin/journal-kinds.ts`
- [x] 5. This order. `payments-duplicate.e2e-spec.ts` (in the API's `test`, own prefix, clean-up as `payments-orange.e2e-spec.ts`), criteria 2 to 5, 9, 10, 12, 13. Then `payments.dto.ts` (`confirmDuplicate`, `confirmOther` as a validated nested object, `PaymentDuplicateDto`), `begin`, `collect`, `current`, the journal line
- [x] 6. The other order. In the same file, criteria 6 to 8, the race included. Then `paying-lock.ts` and the query. Check that the race test fails when the lock's line is removed, and note it in Result
- [x] 7. The changed tests of `payments.e2e-spec.ts` (`## Test Exemption`); `payments.controller.ts` descriptions; `heavy pnpm generate:api`, then `pnpm api:check` (additions only)
- [x] 8. Web, shared parts, behaviour unchanged: `orange-consent.tsx` out of `pay-order.tsx`, `use-seconds-until.tsx` out of `dial-code.tsx`; `payment.test.tsx` and `payment-orange.test.tsx` green with no assertion touched
- [x] 9. `payment-duplicate.test.tsx` (in the web's `__tests__`), criteria 1, 9 to 11, 13, 14. Then `lib/payments.ts` (`withoutCode`, `refused.duplicate`, `payOrder`'s two fields, `paymentAfterLostAnswer`), the order page's strip, `duplicate-screen.tsx`, `confirm-payment.tsx`, `payment-view.tsx`, `pay-order.tsx`
- [x] 10. Every text of plan.md, fr + en; `failure.reasons.DUPLICATE` deleted; `pnpm lint:tokens`

## Validation

- [x] Commands green via `heavy` (one verify at close)
- [x] Browser, look first at these five (review round 1; item 5 on the markup and its test, no screen reader):
  1. `/pay` reached offline or throttled: the screen gets its countdown (or « Payer quand même ») once the network is back, without a reload.
  2. Sheet → Held → « Payer avec un autre numéro » → sheet, at 390 and 1440 px: then the page is still clickable and the focus is right.
  3. « Payer quand même » with the Orange box at 390 px in French: the box, its notice and both buttons are reachable.
  4. The Held overlay with its three buttons (also with the longer `heldLate` words): no overflow at 390 and 1440 px.
  5. The change at 0:00 is announced once, the seconds never.
- [x] Browser 390/1440, `/fr` and `/en`, through `binah-heavy binah-serve` and `cdt`: …6 through the real 5 minutes (Wait, Ready, Overlay, paid); Orange …6 with the box; two orders of the same total, order 1 with …9: Held, then Confirm; Closed with and without another number; Ended. Keyboard only once, at each size

## Human to-do

- [ ] (before: later) Drop the story’s throwaway databases (`binah_s0811*`).
- [ ] (before: deploy) In the real-money session: refuse an MTN request on the phone, then pay again at once with the same number. Does MMGate answer `600`? After 5 minutes, « Payer quand même »: one charge only.
- [ ] (before: deploy) In the same session: leave an MTN request unanswered. How long can it still be approved on the phone, and does MMGate end by answering 403? If it can be approved after 10 minutes, raise `OTHER_REQUEST_LIVE_MS`.

## Result

A request identical to an earlier one now waits, then asks to be confirmed: this order's own `600` (5 minutes, then « Payer quand même »), or another order of the same account with the same number and amount (under way for less than 10 minutes: nothing is sent; older or just received: confirmed by name). The header leaves only for a confirmed own `600`. No migration. The real MMGate was never called.

Targeted runs, on `binah_s0811_test` for the e2e:
- API unit, `src/payments`: 226 passed (33 in `duplicate-rule.spec.ts`).
- API e2e, `payments-duplicate`, `payments`, `payments-orange`, `mark-paid`: 97 passed; `journal` passed with them in an earlier run (5 files, 102).
- Web, `payment-duplicate`, `payment`, `payment-orange`, `order-page-payment`, `orders`: 151 passed, then `payment-duplicate` alone 46 with the two Held rows.
- Seen failing first: the rule spec (no module), 2 header tests, 20 of 23 duplicate e2e, the 3 tests of the last web fixes. `payment-duplicate.test.tsx` itself was written with the screens, not run before them.
- The race test fails (`[202, 202]`) with the `lockPayments` line removed, and passes with it.
- API and web typecheck, lint of the touched files, `check-messages`, `check-tokens`, `check-native-elements`, `lint:deps`, `api:check` (additions only): green.

Review round 1 fixes: API unit `src/payments` 232 passed (with 6 for `payableAfter`); e2e `payments-duplicate` 25, `payments` 43, `payments-orange` 23; web, `payment-duplicate`, `payment`, `payment-orange`, `order-page-payment`, `orders`: 189 passed (`payment-duplicate` 82). Seen failing first: 25 web tests, 6 unit, 6 e2e; the amount e2e failed with the old amount put back, and each test-gap assertion with its line broken. Typecheck and lint of web and API (one warning in `providers.spec.ts`, untouched by the fixes), `check-messages`, `check-tokens`, `check-native-elements`, `lint:deps`, `api:check`: green. No verify, build or browser.

Review round 2 fixes (all 12 items): the API adds `askSecondsLeft`, `orangeSecondsLeft` and compares the amount of an own `600`; the page's words and reads follow (plan.md, Decisions). API unit `src/payments` 237 passed; e2e `payments-duplicate`, `payments`, `payments-orange`, `mark-paid`: 105 passed (4 files, `binah_s0811_test`); web `payment-duplicate`, `order-page-payment`, `payment`, `payment-orange`, `orders`: 208 passed. Seen failing first: the new web tests of a behaviour (18 with the old words and code), the new API tests of the two counts and of the amount. The tests of behaviour that already held (database clock, journal line, number place, stale answers, count's cap, order page) were each seen failing with their line broken. Typecheck of API, web and client, lint, `check-messages`, `check-tokens`, `check-native-elements`, `lint:deps`, `api:check` (additions only): green. No verify, build or browser.

Review round 3 fixes (all 6 items; no change of the API contract): web `payment-duplicate`, `order-page-payment`, `payment`, `payment-orange`, `orders`: 220 passed (`payment-duplicate` 112); API unit `src/payments` 238 passed; e2e `payments-duplicate`, `payments`, `payments-orange`, `mark-paid`: 106 passed (`binah_s0811_test`). Seen failing first: 10 new web tests, the overtaken-read test (again with the old condition put back), the success that clears it (with its line removed), the unit test and the e2e of the odd `600`. That e2e names its own client address: its calls pushed a later test of the file past the 120 a minute one address may make to a route. No assertion of an older test changed; two test comments and one test title no longer say 08-03 changes totals. Typecheck of API and web, lint of the touched files, `check-messages`, `check-tokens`, `check-native-elements`: green.

Browser check (criterion 15 and the items above), `binah-serve` on `binah_s0811_browser`, simulated provider, 390 and 1440 px, `/fr` and `/en`. Rows of that database only were changed (ages of operations, reservation ends, totals, one number).
- Held on all four views: Wait; Ready (also with « MTN seulement »); Closed (another number; with another order open; « ne peut plus » with another order open; under 2 minutes); Not said; Ended; Held (both wordings); Confirm (own `600`, other order, Orange with the box, unticked and ticked). No horizontal overflow, buttons reachable, no missing word; no console error but the expected 409 line and the offline test's `ERR_FAILED`.
- The plain Closed with another number was not seen in `/en` at 1440 px (the capture fell during a session refresh); its two Closed variants were.
- Real 5 minutes: the page left open went from Wait to Ready without a reload, then paid after the confirmation. Orange confirmation reached the dial screen.
- Items 1 to 4 above seen (offline: the countdown came back without a reload; « another number » at both widths; Escape gives the focus back, the page stays clickable). Item 5 read on the markup only (one polite region, no timer in it), no screen reader.
- Keyboard: buttons and overlays used by focus then Enter, Space or Escape; the Tab order was not walked, so the two browser lines above stay unticked.

Closure, 31/12:

- Merged 08-02’s final branch (96fc1946, with develop 259ad0fe), then develop 6b333c06 (PR #172, no file differs). Conflicts only in `messages/{fr,en}.json` `errors`: the two `PAYMENT_DUPLICATE_*` texts and develop’s dispute and terms texts both kept. No payment code conflicted. Personal data register unchanged: the story adds one `AuditEntry` kind (no number, no new table), the journal already has its row; `legal-register.spec.ts` green.
- A French time no longer breaks over two lines (`doualaTime`, non-breaking spaces; English « 03:09 » has no space). Its new test was seen failing first. MMGate question 19 added to the study.
- Targeted: API unit `src/payments` and `legal-register` 241 passed; e2e `payments-duplicate`, `payments`, `payments-orange`, `mark-paid` and their migration specs 109 passed (`binah_s0811_test`); web payment, order, cart and date files 236 passed.
- Verify green (`.coding-flow/runs/2026-12-31T04-28-45-251Z-verify.json`): typecheck, test, lint, lint:deps. Green again after merging develop c2353440 (PR #173, launch checklist: scripts, CI and docs), `2026-12-31T04-47-28-302Z-verify.json`; the checklist was regenerated with this story’s two missing lines.
- Browser, production build of the web (`next build`, `next start`, `CSP_ENFORCE=true`), local API with the simulated provider, `binah_s0811_browser`: MTN sheet (fr 390), Wait (fr 390 and 1440), Closed (en 1440 and 390, fr 390), Ready and Confirm (fr 390 and 1440), paid confirmation up to the phone screen, Orange sheet (fr 390) and code (fr 390, en 1440). Each page read carried the enforced policy with a nonce and `strict-dynamic`, no violation, no inline script without nonce; no console error or warning on the reads; no horizontal overflow.
- Tab order walked: Wait (order link, another number, see the order, between header and footer) at 390 and 1440 px; Confirm overlay (Annuler first, Tab and Shift+Tab stay between its two buttons; Escape gives the focus back to « Payer quand même »).
- Seen in the web server log once, not from this story’s files and not traced: next-intl `ENVIRONMENT_FALLBACK` (`i18n/request.ts` sets no time zone).

### Rollback Notes

Revert the story's commits; no migration, no configuration. A `600` reads again « attendez quelques minutes » and two orders are again guarded by MMGate's check only. `PAYMENT_DUPLICATE_CONFIRMED` journal lines stay, shown by their code.

## Test Exemption

Tests of 08-01 and 08-02 to change with the behaviour they describe, none weakened:

| File | Test | Change and reason |
|---|---|---|
| `apps/api/test/payments.e2e-spec.ts` | « one account asks a number 3 times an hour; its owner still may » | …6 becomes a …3 number, refused by the job (`pollIn` twice) between two tries: a `600` now waits, and gives its place back. The 3 tries, the 429, the owner's request and the 4 calls stay |
| `apps/api/test/payments.e2e-spec.ts` | « …0: asked, then confirmed by the job alone: … » | the exact answer gains `duplicate: null` |
| `apps/web/__tests__/{payment,payment-orange,order-page-payment}.test.tsx` | their `payment()` fixture | gains `duplicate: null`, required by the type; no assertion changes |

Review round 1, the story's own tests (the contract gained two fields; one text was wrong):

| File | Test | Change and reason |
|---|---|---|
| `apps/api/test/payments-duplicate.e2e-spec.ts` | the 5 exact answers of `duplicate` (criteria 3, 6 and 9) | gain `holdSecondsLeft: expect.any(Number)`, the new field |
| `apps/web/__tests__/payment-duplicate.test.tsx` | its `duplicate()` and `conflict()` fixtures | gain `holdSecondsLeft: null` and `payableAfterWait: true` on a wait; no assertion changes |
| `apps/web/__tests__/payment-duplicate.test.tsx` | « asks first; confirmed: sent with the yes, … » | the Ready sentence now says « pour cette commande » (P2): the old one could be read as false about another order's money |

Review round 2:

| File | Test | Change and reason |
|---|---|---|
| `apps/api/test/payments-duplicate.e2e-spec.ts` | the 5 exact answers of `duplicate` (criteria 3, 6 and 9) | gain `askSecondsLeft` and `orangeSecondsLeft`, the new fields |
| `apps/web/__tests__/payment-duplicate.test.tsx` | its `duplicate()` fixture | gains the two fields, null; no assertion changes |
| `apps/web/__tests__/payment-duplicate.test.tsx` | « Wait: the English words », « Held: the English words », « Held (/en): … », « Held: no wait is promised … » | « within N minutes » becomes « in N minutes at most » (P3: it read as a deadline), the pattern of the refused promise with it |

Must stay as they are: « …6: a probable duplicate creates nothing: failed at once, with why »; « a retry whose answer is lost does not take the refusal before it for its own »; « one number is asked at most 5 times an hour, … » (five accounts); `providers.spec.ts` « …6: probable duplicate; …9: times out ».

At closure:

| File | Test | Change and reason |
|---|---|---|
| `apps/web/__tests__/cart.test.tsx` | « reads a time as Douala does: « 9 h 05 », whatever the computer’s zone » | the two French expectations hold non-breaking spaces (U+00A0): same words, still exact |
