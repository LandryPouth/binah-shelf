# Plan — Story 08-02

## Implementation Context

Files:
- API `apps/api/src/payments`: `provider/{normalise,simulated.provider}.ts`, new `dial-code.ts` (pure: the code, the amount, the time), `operation-step.ts`, `operation-book.ts` (`writeCollected`, `fail`), `payment-settlement.service.ts` (erase the code), `payments.service.ts` (`pay`, `begin`, `current`), `payments.dto.ts`, `payments.controller.ts` (descriptions); `common/errors/error-codes.ts` and `packages/shared/src/errors.ts`;
- migration `<timestamp>_orange_dial_code` and its `.down.sql`; `openapi.json` and `packages/openapi-client` regenerated;
- web: `components/payments/{pay-order,payment-view}.tsx`, new `components/payments/dial-code.tsx`, `lib/payments.ts` (`payOrder` hardcodes `operator: "MTN"`), `messages/{fr,en}.json`;
- tests: `payments/provider/normalise.spec.ts`, `payments/dial-code.spec.ts`, `payments/payment-state.spec.ts`, `test/payments-orange.e2e-spec.ts`, `test/payments.e2e-spec.ts` (two tests refuse Orange today), `test/migrations/`, web `__tests__/{payment,payment-orange,order-page-payment,help-page}.test.tsx`.

Search anchors: `PAYMENT_OPERATOR_UNAVAILABLE`, `MIN_HOLD_LEFT_MS`, `writeCollected`, `tellingOperation`, `PAYMENT_POLL_FOR_MS`, `numberOrange`, `checking.ended`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a second open operation, a change to `ProviderOperation_one_open`, the job's schedule, `markPaid`, any ledger entry, the duplicate header.

## Decisions

All « Assumption (owner absent) », taken on 30/12/2026 after the situations review. Order of reasons: nobody pays twice and no money goes to the wrong person; the reader knows what to do next; the smallest story.

- **No « Relancer ».** The study does not say that an old code dies after 180 s, nor that it dies when another is given. Two codes on one order are two possible charges. The reader is not stuck without it: a reservation lasts 15 minutes at most, a refused code can be retried at once, and an order that ended can be placed again. It also removes the review's questions on two numbers, two successes and their refunds. The price, accepted: a reader who misses the 3 minutes, when MMGate does not answer 403, waits for the end of the reservation.
- **No early cancel after a missed code.** Same reason: the first code may still be paid.
- **No number or operator copied onto the operation.** With one operation open at a time, the intent's number changes only once the earlier one is final with nothing taken: it is always the number of the only operation that can succeed.
- **The number decides, a contrary `operator` is not an error.** Refusing it would add a code and a text for a case the page cannot produce. The dangerous side (an Orange number labelled MTN) is refused by the consent rule.
- **Consent is not stored.** No Orange operation can exist without it: the row and its `createdAt` are the record. One exception: an unknown number sent as MTN and answered by Orange; the code screen then says the 3 minutes itself.
- **Our own `tel:` link, never `TEL_URI`.** The page gets a checked code only, so there is no scheme to attack. `#` is written `%23`.
- **« Composer » on Android only.** Apple documents that the Phone app does not dial a link holding `*` or `#` (not checked on a device: owner's test). A button that does nothing is worse than none; the code stands in large type everywhere.
- **A missing or different amount shows no code.** `MONTANT_A_COMPOSER` may include a fee, nobody knows (question 16). A reader must never pay another amount than the order's.
- **The time to dial counts from before the call**, so the page never gives more time than Orange does, and ends 1 minute before the reservation, so the job can still read the payment (every 30 s after 2 minutes). Hence 4 minutes: 3 to dial, 1 to be read.
- **`secondsLeft`, not a date**: a phone whose clock is wrong would hide a good code or show a dead one.
- **The code is not withdrawn when the shop is suspended.** 3 minutes, very rare, the money is owed back and said so; a check would lock the shop's row at every read.
- **No CHECK on the code's column.** A refused write would lose the IDOPER, which is money nobody can follow. The one function that reads the code checks it.
- The « ended » sentence changes for MTN too. « Ne payez pas de nouveau » alone left a reader who never confirmed with nothing to do, for ever. The secret code is what separates the two cases, and only she knows. « Remettre dans le panier » stays hidden (08-01): one tap there would be too easy for someone who did pay.
- API contract: `PaymentDto.dial` and `PayOrderDto.consent` are new; `operator` stays required, its meaning narrows; `PAYMENT_OPERATOR_UNAVAILABLE` is removed. The web changes in the same story; no other client exists.
- Split: with the duplicate rule the diff would pass 2,000 lines. 08-11 needs no migration and touches Orange only through its consent.

Taken during the implementation — Assumption (owner absent):

- An Orange field counts when it holds something: `null`, `''` and `false` are read as absent.
- An IDOPER beside another code than 200 gives no code: it may be another operation's, and a payment on it could not be followed.
- A `USSD_CLIENT` that is there but unreadable is no code, even beside a readable `TEL_URI`. An unreadable `TEL_URI` beside a readable `USSD_CLIENT` changes nothing: the link is never used.
- The order ended before `collect` answered: no code is stored and nothing is alerted, the order is already said over.
- The page never shows the code of the server's render: a page opened again from history could hold one from minutes ago. It reads « Nous demandons votre code » until its first read, which leaves at once.
- The countdown's end hides the code without waiting for the API.
- Past 5 minutes, « Vérification en cours » only for a screen the API never gave (still asking, or never read): it has a « Vérifier maintenant ». `OPEN`, `OVER` and `NONE` never end on it.
- No pill above the Orange screens: « Paiement en attente » is one of the `waiting.*` words kept for MTN.
- « Copier le code » selects the code when the browser gives no clipboard.
- In the sheet, a row disabled by the number shows no hint: « validation avec *126# » is never read by an Orange number (review P3-10). With an unknown number both rows are open and each says its own way.
- Simulated Orange …3: 402 then 403, as for MTN, not after six reads.
- The e2e's Orange bodies go through the real `MmgateProvider` over a fake network, as 08-01's tests do.

Taken after review round 1 — Assumption (owner absent):

- A « send failed » answer (201) with an IDOPER gives no code; the operation is followed.
- `CLIENT_VALIDATION_SEC`: 180 when missing (`null`, `''`, `false`), a decimal floored, anything unreadable or under 1 second is no code (`NONE` and the alert).
- Without a code field, only `MODE_ORANGE: CLIENT_INITIE` makes an answer an Orange one.
- A code starting with `**`, `##` or `*#` is refused. A single `*` or `#` service code (`*21*…#`) still passes: narrowing to the real prefix waits for one real answer (tasks.md).
- No code nor time in a server's render: the payment page gets the step only, the order page no `dial` at all. A code open and not read yet says « Nous lisons votre paiement Orange Money », with no claim about the code.
- Past 5 minutes an Orange page reads every 30 s until the API says the wait is over, rather than once at `holdExpiresAt`: the phone's clock decides nothing.
- The code's time counts from when its answer was asked for, never from when a late one arrived.
- The box names the paying number, and is unticked when the number changes, not only the operator.
- « Payer » stays disabled without the box (criterion 1). A tap on it, or « Aller » on the keyboard, says under the box what is missing and brings it into view. Not a standing line beside « Payer »: in the browser it left the sheet 28 px to scroll at 200 % zoom.
- A paying number is written with unbreakable spaces: cut over two lines, it is misread.
- The order page says « Un code à composer vous attend peut-être » for an Orange payment under way, never « ne payez pas de nouveau » alone: she must still dial.
- « Composer » names the number whose SIM must dial; no way to know it from the page.
- The owner's journal reads « Refusé, annulé par le payeur, ou pas validé à temps » for every 403.

## Design

### Data

`ProviderOperation` gains two nullable columns: `dialCode TEXT` and `dialUntil TIMESTAMP(3)`. No index, no CHECK. Rollback: drop both; 08-01's code ignores them, and an Orange payment in flight is still followed by its IDOPER (only its code disappears from the page).

### Reading the answer

`normalise` adds to `accepted` an optional `orange: { code: string | null, amountXaf: number | null, validationSec: number }`. The code's rule, in `dial-code.ts`: spaces removed; `TEL_URI` must start with `tel:` and is percent-decoded once (a decoding error is no code); `^[*#][0-9*#]{1,62}#$`; both readable and different → null. The amount goes through `amountOf`. `raw` keeps the kind only, as today.

`payments-writes.spec.ts` keeps raw fields inside `normalise`.

### States

The operation's states do not change. `writeCollected`, on `ACCEPTED` with `orange`: under the locks it already takes, sets the intent's operator to `ORANGE`, and `dialCode` + `dialUntil` when the code is usable (else neither, and one alert). An operation sent as Orange whose answer has no Orange field: same, no code, one alert.

`dialUntil = min(createdAt + validationSec, holdExpiresAt − 60 s)`.

What `current` answers, for operator `ORANGE` and state `WAITING_PHONE`:

| Operation | `dial.step` |
|---|---|
| `SENDING` | `ASKING` |
| `ACCEPTED` / `PENDING`, `dialUntil` null | `NONE` |
| `ACCEPTED` / `PENDING`, now < `dialUntil` | `OPEN`, with `code` and `secondsLeft` |
| `ACCEPTED` / `PENDING`, now ≥ `dialUntil` | `OVER` |

Any other payment state: `dial` is null. The code is erased by `fail`, by a success, and by the move to `REQUIRES_REVIEW` (`dialUntil` stays).

### `begin`

Same locks, same order (account, intent, order, shop). The operator is `operatorOf(msisdn) ?? body.operator`, computed before the transaction with the consent check. The minimum reservation is 4 minutes for `ORANGE`, 2 for `MTN`.

### Screens

Texts are final. `{number}` is the paying number, `{time}` the reservation's end, amounts come from the API.

| Screen | Must show |
|---|---|
| « Payer avec » sheet | Both operators. The one of a known number is selected and the other disabled; both free while the number is empty or unknown. Under the field: `operatorFollows`, or `operatorChoose` for a whole number neither operator is known to own. An Orange number is prefilled like any other. For Orange: `orangeNotice`, then the checkbox `consent` (unticked again when the operator changes), « Payer » disabled until ticked; trying it, or « Aller », says `refused.PAYMENT_CONSENT_REQUIRED` under the box. The box names the number once it is whole (`consentNumber`), and is unticked when the number changes. |
| `ASKING` | `asking.title`, `asking.text`. No code, no countdown. |
| `OPEN` | `open.title`, `open.text`; the code in large mono type, selectable; the amount; « Composer » (Android) then « Copier le code »; the countdown with `open.left`; `open.amount`; the steps, « Code reçu » done. Not the reservation's countdown: one clock at a time. |
| Server render, code open | `reading.title`, `reading.text`. No code, no countdown, no button; the first read leaves at once. |
| `OVER` | `over.title`, `over.text`; « Vérifier maintenant »; « Voir la commande ». No code, no « Réessayer ». |
| `NONE` | `none.title`, `none.text`; the same two buttons. |

The page reads every 3 s for 5 minutes on an Orange payment (3 for MTN), and at once when it becomes visible again. After that it reads every 30 s until the order ended; `OVER` and `NONE` stay as long as the API says them: never the generic « Vérification en cours » for them. The device is known after mount only, as `Countdown` does.

### Texts

New, under `orders.payment`:

| Key | fr | en |
|---|---|---|
| `orangeHint` | code à composer, valable 3 minutes | a code to dial, valid for 3 minutes |
| `operatorFollows` | L’opérateur suit le numéro. | The operator follows the number. |
| `orangeNotice` | Préparez le téléphone du numéro qui paie. Vous aurez 3 minutes pour composer un code et valider. Passé ce délai, vous devrez peut-être commander de nouveau. | Have the paying number’s phone ready. You will have 3 minutes to dial a code and approve. After that, you may have to order again. |
| `consent` | J’ai lu et j’accepte : je compose le code dans les 3 minutes sur le téléphone du numéro qui paie. | I have read and accept: I dial the code within 3 minutes on the paying number’s phone. |
| `consentNumber` | J’ai lu et j’accepte : je compose le code dans les 3 minutes sur le téléphone du {number}. | I have read and accept: I dial the code within 3 minutes on the phone of {number}. |
| `operatorChoose` | Choisissez l’opérateur de ce numéro. | Choose this number’s operator. |
| `dial.reading.title` | Nous lisons votre paiement Orange Money. | We are reading your Orange Money payment. |
| `dial.reading.text` | Un instant. | One moment. |
| `dial.open.callFrom` | « Composer » sert si le {number} est dans ce téléphone : choisissez sa SIM. Sinon, composez le code sur l’autre téléphone. | “Dial” works if {number} is in this phone: choose its SIM. If not, dial the code on the other phone. |
| `notice.underWayOrange` | Un paiement Orange Money est en cours pour cette commande. Un code à composer vous attend peut-être : touchez « Suivre le paiement ». S’il n’est pas confirmé avant la fin de la réservation, la commande se termine d’elle-même. | An Orange Money payment is under way for this order. A code to dial may be waiting for you: tap “Follow the payment”. If it is not confirmed before the reservation ends, the order ends by itself. |
| `dial.asking.title` | Nous demandons votre code à Orange Money. | We are asking Orange Money for your code. |
| `dial.asking.text` | Préparez le téléphone du {number}. Le code s’affichera ici. | Have the phone of {number} ready. The code will show here. |
| `dial.open.title` | Composez ce code. | Dial this code. |
| `dial.open.text` | Composez-le depuis le téléphone du {number}, puis entrez votre code secret Orange Money. | Dial it from the phone of {number}, then enter your Orange Money PIN. |
| `dial.open.amount` | Si Orange Money vous demande le montant, entrez exactement {amount}. | If Orange Money asks for the amount, enter exactly {amount}. |
| `dial.open.call` | Composer | Dial |
| `dial.open.copy` / `copied` | Copier le code / Code copié. | Copy the code / Code copied. |
| `dial.open.left` | pour composer et valider | to dial and approve |
| `dial.steps.received` | Code reçu d’Orange Money | Code received from Orange Money |
| `dial.over.title` | Le temps pour composer le code est passé. | The time to dial the code is over. |
| `dial.over.text` | Ne composez plus ce code. Vous avez entré votre code secret ? Ne payez pas de nouveau, nous vérifions. Sinon, rien n’a été débité : votre commande se termine à {time}, et vous pourrez commander de nouveau ces livres. | Do not dial this code any more. Did you enter your PIN? Do not pay again, we are checking. If not, nothing was charged: your order ends at {time}, and you can then order these books again. |
| `dial.none.title` | Orange Money n’a pas donné de code utilisable. | Orange Money gave no usable code. |
| `dial.none.text` | Si une demande de {amount} arrive sur le téléphone du {number}, vous pouvez la valider. Sinon, rien ne sera débité : votre commande se termine à {time}, et vous pourrez commander de nouveau ces livres. | If a request for {amount} arrives on the phone of {number}, you can approve it. If not, nothing will be charged: your order ends at {time}, and you can then order these books again. |
| `refused.PAYMENT_CONSENT_REQUIRED` (and `errors`) | Cochez la case pour payer avec Orange Money. | Tick the box to pay with Orange Money. |

Words that become false (fr and en, each):

| Where | Change |
|---|---|
| `orders.payment.soon`, `numberOrange`; `orders.refused` and `errors` `PAYMENT_OPERATOR_UNAVAILABLE` | deleted |
| `orders.payment.waiting.*`, `steps.sent`, `phone.*` (« vous envoie une demande », `*126#`, the drawn phone) | true for MTN only: never rendered for Orange |
| `orders.payment.unsure` (« une demande de paiement y est peut-être déjà ») | « Nous n’avons pas reçu la réponse. Rechargez cette page avant de réessayer : si un paiement est en cours, elle le montrera. » / “We did not get the answer. Reload this page before trying again: if a payment is under way, it will show it.” |
| `orders.payment.checking.ended` (payment page and order page) | « Cette commande est terminée et nous vérifions encore son paiement. Ne validez plus rien sur votre téléphone. Vous avez déjà entré votre code secret ? Ne payez pas de nouveau : si l’argent nous arrive, il sera à vous rembourser. Sinon, rien n’a été débité : vous pouvez commander de nouveau ces livres. » / “This order is over and we are still checking its payment. Do not approve anything more on your phone. Did you already enter your PIN? Do not pay again: if the money reaches us, it will be owed back to you. If not, nothing was charged: you can order these books again.” |
| `orders.payment.failure.reasons.REFUSED` | « Le paiement a été refusé, annulé, ou n’a pas été validé à temps. Rien n’a été débité. » / “The payment was declined, cancelled, or not approved in time. Nothing was charged.” |
| `PAYMENT_TOO_LATE` (`orders.refused`, `errors`, and the API's message; « moins de 2 minutes ») | « La réservation de vos livres se termine trop tôt pour payer. Commandez de nouveau ensuite. » / “Your books’ reservation ends too soon to pay. Order again afterwards.” |
| `help.topics.pay.hint` | « MTN MoMo ou Orange Money » / “MTN MoMo or Orange Money” |
| `help.faq.items.pay.a` | « Sur la page de votre commande, touchez « Payer » et indiquez le numéro qui paie. Avec MTN MoMo, vous confirmez la demande reçue sur votre téléphone. Avec Orange Money, vous composez dans les 3 minutes le code affiché. Votre code secret se tape sur votre téléphone, jamais sur Binah Shelf. Un paiement n’est confirmé que par l’opérateur. » / “On your order’s page, tap “Pay” and give the paying number. With MTN MoMo, you confirm the request received on your phone. With Orange Money, you dial the code shown within 3 minutes. You type your PIN on your phone, never on Binah Shelf. Only the operator confirms a payment.” |
| OpenAPI descriptions of `operator` and the 422 (`payments.dto.ts`, `payments.controller.ts`); the comment above `PayOrder` | rewritten |

Checked and still true: `withText`, `notice.underWay`, `checking.text`, `numberLimited`, `myAccount.soon.payment`, `sell.*`.

## Order of work

1. `dial-code.ts` and `normalise` (tables first), simulated scripts.
2. Migration, `writeCollected`, erasing the code, `readerState` → `dial`.
3. `pay` / `begin` / `current`, DTO, error codes, OpenAPI; e2e.
4. Web: sheet, then the four screens, then the texts that became false.
5. Browser check, four combinations.

## Security Questions (for the STRICT review)

- Can one order have two operations that may both be paid, by any path?
- Can a string from the provider reach an `href`, a log, Sentry or the journal?
- Can an Orange request leave without consent (other label, spaces, `+237`, retry)?
- Can a reader read another reader's code?

## Test Plan

| Criterion | Proof |
|---|---|
| 1 | web `payment-orange`; e2e: no `consent`, `false`, an Orange number labelled MTN: 422, no row, `collect` not called |
| 2 | e2e with …0 up to `PAID`, `dialCode` null after; web: the `OPEN` screen then « C'est payé. » |
| 3 | e2e, one case per row of the criterion; the last with a provider double |
| 4 | e2e: operation dated back 100 s, `current` and a second `POST`; 404 for another reader; web: countdown from `secondsLeft` with a wrong device clock |
| 5 | e2e: dated back 181 s, then 400; web: words of `OVER`, no retry button, still `OVER` after 5 minutes |
| 6 | e2e …4 and …3; web: `checking.ended` on both pages |
| 7 | `dial-code.spec.ts` and `normalise.spec.ts` tables; e2e …5: one report, holding neither code nor number |
| 8 | e2e at 3 min for both operators; unit: `dialUntil` near the reservation's end |
| 9 | web with an Android, an iPhone and a desktop user agent; `href` exact |
| 10 | web: every Orange screen and the help page rendered in both languages, refused patterns (`126`, « reçu une demande », « bientôt », “coming soon”) |
| 11 | `cdt`, outside verify, noted in tasks.md |

Tests to change, with a line in `## Test Exemption`: the ones of 08-01 that say Orange is refused, « bientôt », or « ne payez pas de nouveau » alone.

## Risks for the reviewer

- Everything on Orange rests on the study's reading of the documentation: no real answer was ever seen. The field names, the code's shape and the amount may differ; then the reader sees `NONE`, not a wrong code.
- The operator list by prefix is Google's; a number it gets wrong is caught only by the answer.
- MMGate may never close a code nobody dialed: each one would reach the owner's review after 24 h (question 14; 08-09).
- If another SIM can pay the code, a refund to the paying number would go to somebody else (question 15; 08-07 must have the answer before it pays).

## Acceptance Traceability

1. → `apps/web/__tests__/payment-orange.test.tsx::criterion 1: Orange prefilled and selected, the notice and the box; « Payer » disabled until ticked, then sends the consent`; `apps/api/test/payments-orange.e2e-spec.ts::criterion 1: without the box ticked: 422, no row, nothing sent, whatever the operator is called`
2. → `apps/api/test/payments-orange.e2e-spec.ts::criterion 2: …0: the code and at most 180 s, then paid by the job, the code erased`; `apps/web/__tests__/payment-orange.test.tsx::criterion 2: paid once the job read it: « C’est payé. »`
3. → `apps/api/test/payments-orange.e2e-spec.ts::criterion 3: %s: the intent’s operator`; `apps/api/test/payments-orange.e2e-spec.ts::criterion 3: an unknown number sent as MTN, answered with an Orange code: the Orange screen`
4. → `apps/api/test/payments-orange.e2e-spec.ts::criterion 4: 100 seconds later, a reload or « Payer » again: the same code, about 80 seconds, one collection; another reader: 404`; `apps/web/__tests__/payment-orange.test.tsx::OPEN: the code, the amount, one countdown from the server’s seconds whatever the phone’s clock, the steps`
5. → `apps/api/test/payments-orange.e2e-spec.ts::criterion 5: the time over: no code, no second one; paid if the job then reads 400`; `apps/web/__tests__/payment-orange.test.tsx::criterion 5: OVER says not to dial and what to do in each case, offers no second code, and stays past 5 minutes`
6. → `apps/api/test/payments-orange.e2e-spec.ts::criterion 6: …4, nobody dials: the reservation ends, the payment is still checked, the order ended`; `apps/api/test/payments-orange.e2e-spec.ts::criterion 6: …3, refused: the code erased, and « Réessayer » starts a second operation`; `apps/web/__tests__/payment-orange.test.tsx::criterion 6: the order ended: without the secret code nothing was charged, these books can be ordered again`; `apps/web/__tests__/order-page-payment.test.tsx::%s, payment still unknown: do not confirm nor pay again, no books back in the cart`
7. → `apps/api/test/payments-orange.e2e-spec.ts::criterion 7: …5, an amount to type that is not the order’s: no code, one alert with neither code nor number, still followed`; `apps/api/test/payments-orange.e2e-spec.ts::criterion 7: %s: no code, one alert, followed`; `apps/api/src/payments/dial-code.spec.ts::%s: no code`; `apps/web/__tests__/payment-orange.test.tsx::criterion 7: NONE says there is no code, covers a request on the phone, and stays past 5 minutes`
8. → `apps/api/test/payments-orange.e2e-spec.ts::criterion 8: 3 minutes of reservation left: Orange is too late and nothing is sent, MTN still goes`; `apps/api/test/payments-orange.e2e-spec.ts::criterion 8: a code never stays open in the last minute of the reservation`; `apps/api/src/payments/dial-code.spec.ts::counts from the operation’s creation, and ends 1 minute before the reservation at the latest`
9. → `apps/web/__tests__/payment-orange.test.tsx::criterion 9: on an Android phone, « Composer » dials the checked code; « Copier le code » copies it`; `apps/web/__tests__/payment-orange.test.tsx::criterion 9: on %s, no « Composer »: the code is read and copied`
10. → `apps/web/__tests__/payment-orange.test.tsx::criterion 10: no Orange screen speaks of a request received, of *126# or of « soon » (/%s)`; `apps/web/__tests__/help-page.test.tsx::the FAQ says how to pay with MTN and with Orange (story 08-02); the 4-digit code (09-01) and the dispute (09-04) are here`
11. → **outside verify**: no test proves it; it was a browser check with `cdt` (evidence under the criterion in spec.md), 390 px `/fr` and 1440 px `/en`

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert, then `<timestamp>_orange_dial_code.down.sql` (two nullable columns). Payments under way keep being followed.

## Review findings


### Round 1 — FAIL (money, Opus: FAIL; situations, words and tests, Sonnet: PASS) — 0 P0, 0 P1, 1 P2, 17 P3

- [x] P2-1 provider/normalise.ts, `case collect` (`orangeOf(body, unexpected === undefined)`) — « send failed » (`ETAT 201`) with an IDOPER and the Orange fields still gives a code to dial, against the Decision « an IDOPER beside another code than 200 gives no code » — fix: `etat === 200 && !twice`; a 201 row in the test that only tries 500; result `NONE`, the alert, the operation still followed.
- [x] P3-1 orders/[ref]/pay/page.tsx:42, orders/[ref]/page.tsx:42 (order-view.tsx:80) — the live code is serialised in the server's page although never displayed — fix: strip `code` and `secondsLeft` on the server (pay page), no `dial` content the order page does not use; a test that reads the props or payload, not `textContent`.
- [x] P3-2 normalise.ts, `CLIENT_VALIDATION_SEC` — `90.5` or `'90 s'` becomes 180, more than the provider gave — fix: floor a decimal; present but unreadable gives no code; correct the test row that fixes the wrong side.
- [x] P3-3 dial-code.ts `CODE` — accepts service codes (`**21*…#` is call forwarding) that would become the « Composer » link — fix: refuse `**`, `##` and `*#` starts.
- [x] P3-4 normalise.ts `MODE_ORANGE` — `'NON'` or `0` counts as Orange — fix: without a code field, only `CLIENT_INITIE` does; add it to the real-service checks of tasks.md.
- [x] P3-5 payment-view.tsx:57,92 — `OVER` and `NONE` go stale after polling stops at 5 minutes (« vous pouvez la valider » after the end) — fix: one more read at `holdExpiresAt`.
- [x] P3-6 messages/fr.json:4028 and en — the owner's journal says « Refusé ou annulé par le payeur » for every 403 — fix: add « ou pas validé à temps ».
- [x] P3-7 payment-view.tsx `onAsked` — `at: Date.now()` at arrival over-states the time left on a slow answer — fix: stamp at the send.
- [x] P3-8 order-view.tsx:76 `orders.payment.notice.underWay` — back on the order page within the 3 minutes she reads « ne payez pas une seconde fois » and may not dial — fix: an Orange sentence saying a code may be waiting on the payment page.
- [x] P3-9 dial-code.tsx:46 — a reload says « nous demandons votre code » while it exists — fix: a neutral sentence when the server said `OPEN`.
- [x] P3-10 pay-order.tsx:92 — the MTN row shows « *126# » to someone paying with Orange, criterion 10's test renders neither the sheet nor the refusals — fix: hide the hint on a disabled row; the test renders the sheet.
- [x] P3-11 pay-order.tsx:161 — « l'opérateur suit le numéro » is false for an unknown prefix — fix: ask to choose the operator.
- [x] P3-12 pay-order.tsx:107 — box not ticked: « Aller » on the keyboard does nothing and « Payer » gives no reason — fix: say what is missing, bring the box into view, reachable by keyboard.
- [x] P3-13 dial-code.tsx:100, consent text — « mon téléphone » and « Composer » when the paying number is another phone or SIM — fix: name the number that must dial.
- [x] P3-14 tasks.md, real-money to-do — add « too little balance » and « wrong PIN », and what the page then says.
- [x] P3-15 dial-code.tsx:93 `break-all` — a longer code breaks in the middle and is misread — fix: one line that shrinks or scrolls (ScrollArea).
- [x] P3-16 untested: `ASKING` past 5 minutes, the copy fallback, the `pageshow` re-read, an order ended before `collect` answers, retyping a number clears the field's error (`setProblem(false)`, pay-order.tsx:152), the sheet in `/en`.
- [x] P3-17 tasks.md:47 `## Test Exemption` — name the eight tests of the proof scan, each with its reason (reviewer: six kept or renamed, `payment.test` :88 and :104 void in part).
- [x] Browser check (criterion 11), lists of both reviewers merged in the fixer's brief. Two defects found and fixed (015491d9): the sheet at 200 % zoom, the paying number cut over two lines.

### Round 2 — PASS (Opus, only the round 1 fixes, `d34ededd..9254e07a`)

- [x] P3 `apps/web/components/payments/pay-order.tsx` (consent alert's `ref`) — it scrolls to the alert at every render: typing the number again pushes the field out of view — fix: scroll once per try; the alert goes when the number changes; a test on `scrollIntoView`.
  - Done: scrolls once per try (state counter and effect), and the alert goes as the number is retyped.
- [x] P3 `apps/web/components/cart/order-view.tsx:76` (`notice.underWayOrange`, fr and en) — a reader who already typed her secret code reads that a code may be waiting — fix: add « Vous avez déjà entré votre code secret ? Ne payez pas de nouveau. » and its English.
  - Done: sentence added in fr and en.
- [x] P3 `apps/web/components/payments/payment-view.tsx` `read()` — signed out or a 404 leaves a read every 30 s without end — fix: stop, and refresh as `readAgain` does; a test.
  - Done: signed out or a refused read (4xx) stops the reading and the listeners, then refreshes.
- [x] P3 `spec.md` Requirements, « The answer says what the screen shows » — two sentences older than the decisions (`MODE_ORANGE` alone counts only as `CLIENT_INITIE`; unreadable seconds give no code) — fix: update them.
  - Done: both sentences of spec.md updated.
- [x] P3 tasks.md / plan.md — the proof scan finds no traceability row for criterion 11, and three removed or renamed 08-01 titles (`help-page.test.tsx:205`, `payment.test.tsx:59`, `:152`) it does not see named — fix: a row for criterion 11 saying it was a browser check, and the exact old titles under `## Test Exemption`.
  - Done: row for criterion 11 reworded, traceability rows marked `→` so the scan reads them all; exact old titles in tasks.md.
