# Plan — Story 08-11

## Implementation Context

Files:
- API `apps/api/src/payments`: new `duplicate-rule.ts` (pure) and `paying-lock.ts`; new `database-clock.ts` (`databaseNow` moved out of `payments.service.ts`, which imports `operation-book.ts`: both need it); `payments.service.ts` (`pay`, `begin`, `collect`, `current`), `operation-book.ts` (`writeCollected`, a journal line), `payments.dto.ts`, `payments.controller.ts` (descriptions), `public/index.ts` (`databaseNow`'s path); `provider/{payment-provider,mmgate.provider,simulated.provider}.ts`; `common/errors/error-codes.ts` and `packages/shared/src/errors.ts`; `packages/shared/src/audit.ts` and `admin/journal-kinds.ts`; `openapi.json` and `packages/openapi-client` regenerated;
- web `apps/web`: `components/payments/{payment-view,pay-order,dial-code}.tsx`; new `components/payments/{duplicate-screen,confirm-payment,orange-consent,use-seconds-until}.tsx`; `lib/payments.ts`; `app/[locale]/(reader)/orders/[ref]/page.tsx` (what it strips); `messages/{fr,en}.json`;
- tests: `duplicate-rule.spec.ts`, `provider/providers.spec.ts`, `test/payments-duplicate.e2e-spec.ts`, `test/payments.e2e-spec.ts`, web `__tests__/payment-duplicate.test.tsx`.

Search anchors (08-02 may still move lines): `begin`, `giveBack`, `MIN_HOLD_LEFT_MS`, `writeCollected`, `withoutCode`, `paymentAfterLostAnswer`, `useSecondsUntil`, `failure.reasons.DUPLICATE`, `AlertOverlay`, `CART_LOCK_CLASS`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a second open operation; a column for the wait; the header on any path but a confirmed own refusal; a change to `packages/ui`; any trace of another account.

## Review of the spec: findings and decisions

Situations review of 30/12/2026. Every claim was checked in the code.

| Finding | Decision | Where |
|---|---|---|
| P1-1 pays twice across two orders | Accepted and widened: also on the first « Payer », and under a new lock, the account's being shared (`FOR SHARE`) | spec « Another order », criteria 6 to 8; « The rule » |
| P1-2 no screen for an ended order | Accepted | criterion 10; screen Ended |
| P1-3 the 409 leaves her where she was | Accepted, lost answers included | criterion 11; « After an answer » |
| P2-1 stale countdown | Accepted | criterion 1; « Reading » |
| P2-2 wrong reservation maths | Accepted; the three values became one `step` | spec « The API », criterion 9 |
| P2-3 two clocks | Accepted for a `600`. `PaymentSettlement` keeps the job's clock: it recognises its own retry by `settledAt`, and there it only opens a question | spec « This order » |
| P2-4 A, then B, then A | Accepted: A goes at once, without the header | criteria 2 and 4 |
| P2-5 the overlay cannot disable its button | Second way: `onConfirm` answers `false`, the reason by the box; `packages/ui` untouched | criterion 13; Overlay |
| P2-6 a broken test, a simulator too short | Accepted | « Test Plan », `## Test Exemption` in tasks.md |
| P2-7 number and amount missing | Accepted | « Texts » |
| P3 guard order | Accepted | spec « The API » |
| P3 stale overlay | Accepted as it is for a newer `600`; refused for another order, whose name and state are sent back | Edge Cases; `confirmOther` |
| P3 odd `600` | Accepted, with no new state: its wait lasts until the reservation ends | criterion 9 |
| P3 suspended shop | Covered by the read after a refusal | Edge Cases |
| P3 in flight, words, « Annuler », focus, journal | Accepted | « Overlay », « Texts », « Accessibility » |
| Choice 1: a request received on another order only changes the overlay's words | Changed: it must be confirmed by name on a first « Payer » too. MMGate counts from the request, we from the money: one asked 12 minutes ago and received 1 minute ago passes its check | criterion 7 |

## Decisions

« Assumption (owner absent) » on 30/12/2026, except the first.

- **Owner decision 10 (14/12/2026) is kept whole**: 5 minutes, then a confirmation; another number at any time.
- **10 minutes for a request under way on another order**, not 5: it is MMGate's own window, during which the operator may still take the money and she may be typing her code. It never shortens the 5 minutes. After it, MMGate would let the request through: our question takes over, and she decides.
- **24 hours** for an old request: the time the job follows one. An `UNKNOWN` never leaves that state before 08-09; it must not ask a question for ever.
- **On the first « Payer » too.** The page of an ended order tells her to order again: that is exactly when the first request may still be paid. Stopping before the call also spares her a `600` and its 5 minutes.
- **The header needs this order's own `600`.** Confirming another order's request alone does not switch MMGate's check off. The price: a reader who wants both orders may confirm twice.
- **`confirmOther` sends back what she read.** A boolean could confirm an « still being checked » that has become « received ».
- **One pair of codes** for both causes: to her it is one question. `here` tells the web whether the payment page has something to show.
- **Why the confirmation stays**, the simpler rule being « wait until MMGate accepts again »: that takes about 10 minutes (study §4.1) of a 15-minute reservation. One wrong digit would cost her the order.
- **It cannot charge this order twice**: at most one operation is open, and none is sent while another is open, unknown, under review or paid.
- **No column, no migration.** The latest operation says « duplicate » and when; its intent holds the number and the amount. The intent's number only changes with a new operation, so for any operation not `CANCELLED` it is that operation's number. A new operation makes the refusal the past: a confirmation serves once.
- The confirmation fields without a cause are ignored, not refused: the safe result.
- One other request is named even if several match: one is enough to stop and think.
- `PAYMENT_FAILED` keeps its action for a `600`; its label becomes « Paiement non abouti », the cause already says « Doublon probable ».
- **Not split.** About 1,500 lines with tests, without the generated files, no migration, one rule: one reviewer. The API without the screens would leave a 409 nobody explains.

Found while coding (30/12/2026), each « Assumption (owner absent) »:

- **A Ready or Closed page also reads when the reservation ends** (by the phone's clock, which only says when to ask), then every 30 s until the order is over. « Reading » below listed no such read: a page left open would have kept offering a request after the end, against criterion 10.
- **An overlay closed by what the page reads gives the focus to the new title**: its opening button may be gone with it (criterion 14).
- `DUPLICATE_STEPS` and `OTHER_REQUEST_STATES` are declared in `payments.dto.ts`, not `duplicate-rule.ts`: the other way round is an import cycle (`lint:deps`).
- The confirm overlay and the held overlay stay mounted, closed, after their first use: that is how the focus returns to the button that opened them.

Review round 1 (30/12/2026), each « Assumption (owner absent) »:

- **The API says whether a wait can be kept**: the `…_WAIT` 409 gains `payableAfterWait` (database clock, the operator's minimum, the same function as the screen's `CLOSED`). Missing or unreadable: the web promises no wait.
- **`duplicate` gains `holdSecondsLeft`**, the reservation's seconds on the server's clock: the only server value the page can count its end from. Both fields are additions.
- **Another order's request is named on Ready, Closed and Wait**, in a sentence of its own, unless `waitOther` already names it: no money sentence can then be read as being about it.
- **An order not ended with no readable `duplicate`** (none, or a step the page does not know) shows the `title`, `unsaid` and another number: nothing is promised, and it is never said over.
- **The single read on arrival became a retry**: every 3 s while the page holds only the server's render. A screen that appears from an answer just read does not read it again.
- **« Payer quand même » answered `…_CONFIRM` because what it named changed** asks again with the new words (Orange: the box anew). A 409 `here: true` of another kind still shows the page with no toast.

Review round 2 (30/12/2026), each « Assumption (owner absent) »:

- **« Same request » holds for this order too**: its own plain `600` counts only for the amount it was for (`intent.amountXaf` = the order's total), in `begin` and in `current`. After a change of total the request goes at once, without the header (no story changes an existing order’s total today, 08-03 sets the fee at creation: a guard). What the web says is asked now, or of another order, is the order's total; the past request keeps its own.
- **The API says until when a number can be asked**: `askSecondsLeft` and `orangeSecondsLeft` in `duplicate`, `orangeSecondsLeft` in the `…_WAIT` 409. The minimums stay in the API alone; all additions.
- **Under Orange's 4 minutes, « another number » says « MTN seulement »** (Wait, Closed, `heldLate`), live on the page. A server's render keeps only the 0, which stays true.
- **Closed while another order's request is open says « pour le moment »**, title and sentence: that one may be refused. The web cannot tell what closed the number, so nothing is said either way of the future.
- **A tap's read that fails marks the answer out of date** (`at` null): no count nor « Payer quand même » until a read succeeds, every 3 s. The overlay is not reopened by itself; the page then names the other order.

Review round 3 (31/12/2026), each « Assumption (owner absent) »:

- **An odd `600` keeps its number whatever the amount**: a phone may have been asked.
- **The failure of a tap's read is told once**: the debt is cleared by a read that succeeds, and by the telling, or every retry would say it again.
- **« Pour le moment » ends with `askSecondsLeft`**, counted on the page. It can still be said of a number that its own wait closes for good (the web cannot tell, and the words stay true).

At closure (31/12/2026), after review round 3, « Assumption (owner absent) »:

- **A French time holds no breaking space** (`doualaTime`, « 3 h 09 » on a phone was cut over two lines). In the one function every time of an order goes through, so the order and dial screens gain it too.

## No trap

A reader who really wants two orders, or has only one number:

| Order 1's request | Order 2, same number and amount |
|---|---|
| refused | goes at once |
| paid | one confirmation; if MMGate answers `600`, 5 minutes, then a second one |
| never answered | blocked 10 minutes at most, then one confirmation |

A reservation lasts 15 minutes. If order 2 was created after order 1's request, its reservation outlives the 10 minutes by at least 5, more than either operator needs (2 and 4). If it was created before, the wait may not fit: the screen says `CLOSED`, she pays with another number or orders again, once, and the new order fits.

## Design

### The rule (`duplicate-rule.ts`, pure)

Constants: `DUPLICATE_WAIT_MS` 5 min, `OTHER_REQUEST_LIVE_MS` 10 min, `OTHER_REQUEST_FOLLOWED_MS` = `POLL_GIVE_UP_AFTER_MS`, `OTHER_REQUEST_RECEIVED_MS` 10 min.

- `ownRefusal(latest, heldUntil, sameAmount)` → null, or `{ operationId, waitUntil }`: `CANCELLED` and `answerKindOf(raw) = 'duplicate'`; `waitUntil` = `settledAt + 5 min`, or `heldUntil` when `raw` has the key `etat`. Not the same amount: null, unless `raw` has that key.
- `otherRequest(rows, now)` → null, or `{ orderRef, state, waitUntil: Date | null }`: the spec's table and its priority.
- `duplicateRule(own, other)` → null, or `{ here, waitUntil, other }`.
- `duplicateScreen(rule, holdExpiresAt, operator, now)` → `{ step, secondsLeft, canPayOther, other }`.
- `askableSeconds(holdExpiresAt, operator, now)` → whole seconds during which a number of that operator can still be asked.

`begin` and `current` use the same functions and the same query, so the screen and the refusal cannot disagree. `MIN_HOLD_LEFT_MS` moves here if `payments.service.ts` would otherwise be imported back.

The query, one `providerOperation.findMany`: `kind: COLLECT`, `intent: { purpose: COLLECTION, msisdn, amountXaf, orderId: { not }, order: { buyerId } }`, and (`state` in `OPEN_OPERATION_STATES` and `createdAt` after now − 24 h, or `SUCCEEDED` and `settledAt` after now − 10 min). It reads `state`, `createdAt`, `settledAt` and the order's `ref`. `Order` is indexed by buyer: no new index.

### `begin`

1. `lockActiveAccount`, then `lockPayments(tx, buyerId)`: `pg_advisory_xact_lock(PAYING_LOCK_CLASS, hashtext(userId))`, class 811 (free: 502, 606, 701 and 801 are taken; `cron-lock.spec.ts` checks it), then the intent, the order and its shop as today. Only `begin` takes this lock, right after the account, so it closes no cycle with the job, the cancel or the deletion.
2. The operation not `CANCELLED` answers (null), as today.
3. The intent's number and amount and the latest operation, read before the `update` that overwrites them. `ownRefusal` counts only when that number is `msisdn`, and that amount the order's total (the amount not looked at for an odd `600`).
4. Not payable, too late, shop: unchanged. Then the rule on `msisdn` and `order.totalXaf`: `WAIT` → 409; a missing or different confirmation → 409. Both before `numbers.take`.
5. The operation, then the journal line when a confirmation was needed.

It answers null or `{ operationId, confirmed, giveBack }`; `confirmed` = own refusal and confirmation. `collect` passes `confirmDuplicate: true` only then: the key is absent otherwise, so 08-01's assertion on `collect`'s arguments stays as it is. `collect` calls `giveBack()` when the answer is `duplicate` without `unexpected`.

The other order's rows are read, not locked. The job can end that payment at the same moment: she is then told « under way » a second too long, or asked again. Nothing is sent wrongly, because a new request can only come from `begin`, under the same lock.

### Clock

`writeCollected` gives `fail` the time of `databaseNow(tx)`. `current` reads `databaseNow` once for a `600` as it does for Orange, and uses it for `orderEnded` too in that case, so `duplicate` is never set on an ended order.

### States

| Event | Server state | The reader sees | She can |
|---|---|---|---|
| « Payer », nothing similar | new operation, no header | 08-01 / 08-02 screens | — |
| MMGate answers `600` | operation `CANCELLED`, `duplicate.step = WAIT` | Wait, 5:00 | another number, see the order |
| the same, the reservation too short, or an odd `600` | `CLOSED` | Closed | another number if 2 minutes are left, see the order |
| same number sent during the wait | 409 `…_WAIT`, `here: true` | payment page, Wait | as Wait |
| the 5 minutes are over | `READY` | Ready | « Payer quand même », another number, see the order |
| « Payer quand même », confirmed | new operation with the header, journal line | 08-01 / 08-02 screens | — |
| that one answers `600` / times out | new `WAIT` / `UNKNOWN` | Wait, 5:00 / « Vérification en cours » | as Wait / check again |
| the same number sent without the confirmation (old tab) | 409 `…_CONFIRM`, `here: true` | payment page, Ready | as Ready |
| first « Payer », other request under 10 minutes | 409 `…_WAIT`, `here: false`, nothing written | overlay Held | follow the other payment, another number, close |
| the same, the reservation ending before the wait would let it pay | the same, `payableAfterWait: false` | overlay Held, `heldLate`: no wait promised | the same |
| `600`, and other request under 10 minutes | `WAIT` or `CLOSED`, `other.state = OPEN` | Wait or Closed, order 1 named | follow the other payment, another number, see the order |
| first « Payer », other request older, or received | 409 `…_CONFIRM`, `here: false`, nothing written | overlay Confirm, order 1 named | confirm, or cancel |
| the other request changed before she confirmed | 409 again | overlay Held or Confirm with the new words | as shown |
| the same, from « Payer quand même » (`here: true`) | 409 `…_CONFIRM` | the page read again, then overlay Confirm with the new words | confirm, or cancel |
| the read that follows a 409 fails | unchanged | toast `checking.unreadable` | tap again |
| the page's first read fails | unchanged | the server's render, read again every 3 s | as shown, without « Payer quand même » |
| `failure = DUPLICATE`, order not ended, no readable `duplicate` | — | `title`, `unsaid` | another number, see the order |
| the other request is refused | no longer counted | Ready at the next read, or an ordinary « Payer » | pay |
| the reservation ends, or she cancels | order ended, `duplicate = null`, `failure = DUPLICATE` | Ended | see the order |
| the answer is lost | whatever was written | what `current` says, and the `unsure` toast if it is still a refusal | as shown |

### Screens

All on the payment page keep the pill `failure.status`. `<b>` is the number, the amount or the order's reference, never cut (`whitespace-nowrap`). Buttons wrap; full width in the drawers.

| Screen | When | Must show |
|---|---|---|
| Wait | `WAIT` | `title`; `wait`, or `waitOther` when the other request is `OPEN`; `alsoReceived` when it is `RECEIVED`; `orOther`; the clock with `left`; « Suivre l’autre paiement » in that same case; « Payer avec un autre numéro »; « Voir la commande » |
| Wait, not read yet | the server's render, or `WAIT` with no seconds | the same without the clock |
| Ready | `READY`, read by the browser | `readyTitle`, `ready`; `alsoOpen` or `alsoReceived` when there is an other request; `orOther` under Orange’s minimum; « Payer quand même »; « Payer avec un autre numéro »; « Voir la commande ». In a server's render, without « Payer quand même » |
| Closed | `CLOSED` | `closedTitle`, `closed` (`closedPendingTitle`, `closedPending` while the other request is `OPEN` and this number’s time, `askSecondsLeft`, is not over), `alsoOpen` or `alsoReceived` when there is an other request, then `closedOther` or, when `canPayOther` is false, `closedOver`; « Suivre l’autre paiement » as above; « Payer avec un autre numéro » only when `canPayOther`; « Voir la commande » |
| Ended | `failure = DUPLICATE`, `orderEnded` | `endedTitle`, `ended`; « Voir la commande » |
| Not said | order not ended, no readable `duplicate` | `title`, `unsaid`; « Payer avec un autre numéro »; « Voir la commande » |
| Under Orange's minimum | `orangeSecondsLeft` at 0 | `orOther` (on Ready too), `closedOther` and `heldLate` add « (MTN seulement) » |
| Overlay Confirm | « Payer quand même », or a 409 `…_CONFIRM` with `here: false` | `confirmTitle`; `confirmHere`, `confirmOpen` or `confirmReceived` (an other request wins); for Orange on the payment page, the box; « Annuler », « Payer {total} » |
| Overlay Held | 409 `…_WAIT` with `here: false` | `heldTitle`, `held` with the minutes rounded up, or `heldLate` with `{time}` unless `payableAfterWait`; « Fermer » (`orders.payment.close`), « Payer avec un autre numéro » (`alternative` of `AlertOverlay`: back to the sheet, number empty and focused), « Suivre l’autre paiement » (its confirm button, to that order’s payment page) |

« Payer avec un autre numéro » opens the 08-02 sheet with an empty number. The sheet closes before an overlay opens. From the sheet the Orange box is already ticked: `consent` is sent again as it was.

### Overlay

`confirm-payment.tsx`, over `AlertOverlay`. For Orange, `onConfirm` answers `false` while the box is not ticked: the overlay stays, `refused.PAYMENT_CONSENT_REQUIRED` shows by the box (`role="alert"`) and the box takes the focus. The box and its notice move out of `pay-order.tsx` into `orange-consent.tsx`, used by both, naming the number.

Until the answer comes, « Payer quand même » ignores taps and is `aria-disabled`, not `disabled`: the overlay gives it the focus back. An open overlay closes when the page is no longer `READY`, and when the other request changed.

### Reading

- `withoutCode` also empties `duplicate.secondsLeft`, `holdSecondsLeft`, `askSecondsLeft` and `orangeSecondsLeft` (a 0 of the last two is kept: it stays true); the order page uses it too, as it already empties `dial`.
- A `READY` page also reads when `askSecondsLeft` has passed: « Payer quand même » ends with the operator's minimum.
- A read asked after a 409 that fails puts the page back to « not read »: no count, no « Payer quand même », read every 3 s. So does a later read that overtook it and fails. A count that had ended stays at 0.
- The end of the reservation is counted from `duplicate.holdSecondsLeft` and the time of the read, not from the phone's date (`holdExpiresAt` only when the field is missing).
- While the order is not ended the page reads until one read succeeds (every 3 s), on `visibilitychange` (visible) and `pageshow`, and when the count reaches 0; every 30 s (`PAYMENT_SLOW_POLL_MS`) while the other request is `OPEN`.
- A wait that comes with a « Payer » answer is counted from that answer, not from before the request.
- The count is `readAt + secondsLeft`, by `useSecondsUntil` (moved out of `dial-code.tsx`), never above `secondsLeft`. It enables nothing: only `READY` read from the API does. At 0 without `READY`: 00:00, read again every 3 s.

### After an answer

One function for the sheet and « Payer quand même »:

| Answer | From the order page | From the payment page |
|---|---|---|
| accepted | go to `/orders/{ref}/pay` | show it |
| either 409, `here: true` | go to `/orders/{ref}/pay`, no toast | read `current` and show it, no toast |
| either 409, `here: false` | overlay Held or Confirm | the same |
| lost, `current` is a payment not refused | go there | show it |
| lost, `current` has `duplicate` | go there, toast `unsure` | show it, toast `unsure` |
| lost, anything else | as today: toast `unsure`, stay | the same |
| any other refusal | as today: toast, close, `router.refresh()` | the same, and read `current` |

`payments.ts`: `PaymentAnswer`'s `refused` gains `duplicate?`, read from `details` defensively (unreadable: treated as `here: true`, the page then says what is known). `paymentAfterLostAnswer` with `retry` also answers a `FAILED` payment that has `duplicate`; 08-01's test on a `REFUSED` one stays as it is.

### Accessibility

- The payment page's region is already `aria-live="polite"`; the clock is `role="timer"`, `aria-live="off"`, with a spoken label (`Clock`). The new title at 0:00 is therefore said once, the seconds never.
- « Payer avec un autre numéro » and « Voir la commande » are the same elements in Wait, Ready and Closed (stable `key`), so the focus stays. When the focused element goes, the focus moves to the new `h1` (`tabIndex={-1}`).
- Overlays: `role="alertdialog"`, title and description linked, focus trapped; Escape = « Annuler » or « Fermer », nothing is sent.

### Texts

Final. New, under `orders.payment.duplicate`. `{time}` is the reservation's end.

| Key | fr | en |
|---|---|---|
| `title` | Une demande vient d’être envoyée à ce numéro. | A request was just sent to this number. |
| `wait` | Une demande de <b>{amount}</b> a déjà été envoyée au <b>{number}</b> il y a peu. Cette fois, rien n’a été débité. Vous pourrez recommencer avec ce numéro dans 5 minutes au plus. | A request for <b>{amount}</b> was already sent to <b>{number}</b> a short while ago. This time, nothing was charged. You can try again with this number in 5 minutes at most. |
| `waitOther` | <b>{amount}</b> sont déjà demandés au <b>{number}</b> pour votre commande <b>{ref}</b>. Suivez d’abord cet autre paiement. Pour cette commande-ci, rien n’a été débité. | <b>{amount}</b> is already being requested from <b>{number}</b> for your order <b>{ref}</b>. Follow that payment first. For this order, nothing was charged. |
| `orOther` | Ou payez tout de suite avec un autre numéro{network, select, mtn { (MTN seulement)} other {}}. | Or pay now with another number{network, select, mtn { (MTN only)} other {}}. |
| `left` | avant de pouvoir recommencer avec ce numéro | before you can try again with this number |
| `readyTitle` | Vous pouvez recommencer. | You can try again. |
| `ready` | La dernière demande de <b>{amount}</b> au <b>{number}</b> pour cette commande n’est pas passée : rien n’a été débité pour cette commande. Vous pouvez en envoyer une nouvelle. | The last request for <b>{amount}</b> to <b>{number}</b> for this order did not go through: nothing was charged for this order. You can send a new one. |
| `alsoOpen` | Par ailleurs, nous vérifions encore un paiement de <b>{amount}</b> demandé au <b>{number}</b> pour votre commande <b>{ref}</b> : il peut encore aboutir. | Separately, we are still checking a payment of <b>{amount}</b> requested from <b>{number}</b> for your order <b>{ref}</b>: it may still go through. |
| `alsoReceived` | Par ailleurs, nous venons de recevoir <b>{amount}</b> du <b>{number}</b> pour votre commande <b>{ref}</b>. | Separately, we have just received <b>{amount}</b> from <b>{number}</b> for your order <b>{ref}</b>. |
| `unsaid` | Pour cette commande, rien n’a été débité. Vous pouvez payer avec un autre numéro. | Nothing was charged for this order. You can pay with another number. |
| `closedTitle` | Ce numéro ne peut plus payer cette commande. | This number can no longer pay for this order. |
| `closed` | Vos livres sont réservés jusqu’à {time}, et une nouvelle demande au <b>{number}</b> n’est pas possible d’ici là. | Your books are reserved until {time}, and a new request to <b>{number}</b> is not possible before then. |
| `closedPendingTitle` | Ce numéro ne peut pas payer cette commande pour le moment. | This number cannot pay for this order right now. |
| `closedPending` | Vos livres sont réservés jusqu’à {time}, et une nouvelle demande au <b>{number}</b> n’est pas possible pour le moment. | Your books are reserved until {time}, and a new request to <b>{number}</b> is not possible right now. |
| `closedOther` | Payez avec un autre numéro{network, select, mtn { (MTN seulement)} other {}}, ou commandez de nouveau ces livres après {time}. | Pay with another number{network, select, mtn { (MTN only)} other {}}, or order these books again after {time}. |
| `closedOver` | Vous pourrez commander de nouveau ces livres après {time}. | You can order these books again after {time}. |
| `endedTitle` | Cette commande est terminée. | This order is over. |
| `ended` | Rien n’a été débité pour cette demande. Vous pouvez commander de nouveau ces livres. | Nothing was charged for this request. You can order these books again. |
| `anyway` | Payer quand même | Pay anyway |
| `other` | Payer avec un autre numéro | Pay with another number |
| `follow` | Suivre l’autre paiement | Follow the other payment |
| `cancel` | Annuler | Cancel |
| `confirmTitle` | Envoyer une nouvelle demande ? | Send a new request? |
| `confirmHere` | Une demande de <b>{amount}</b> a été envoyée au <b>{number}</b> il y a peu. Si cette demande a déjà été validée sur ce téléphone pour ces livres, ne confirmez pas : ils seraient payés deux fois. | A request for <b>{amount}</b> was sent to <b>{number}</b> a short while ago. If it was already approved on that phone for these books, do not confirm: they would be paid twice. |
| `confirmOpen` | Nous vérifions encore un paiement de <b>{amount}</b> demandé au <b>{number}</b> pour votre commande <b>{ref}</b> : il peut encore aboutir. Ne confirmez que si vous acceptez de payer aussi cette commande-ci. | We are still checking a payment of <b>{amount}</b> requested from <b>{number}</b> for your order <b>{ref}</b>: it may still go through. Confirm only if you agree to pay for this order as well. |
| `confirmReceived` | Nous venons de recevoir <b>{amount}</b> du <b>{number}</b> pour votre commande <b>{ref}</b>. Ne confirmez que si vous voulez payer aussi cette commande-ci. | We have just received <b>{amount}</b> from <b>{number}</b> for your order <b>{ref}</b>. Confirm only if you want to pay for this order as well. |
| `heldTitle` | Un paiement identique est en cours. | An identical payment is under way. |
| `held` | <b>{amount}</b> sont déjà demandés au <b>{number}</b> pour votre commande <b>{ref}</b>. Suivez d’abord cet autre paiement. S’il n’aboutit pas, vous pourrez payer ici avec ce numéro dans {minutes, plural, one {# minute} other {# minutes}} au plus. | <b>{amount}</b> is already being requested from <b>{number}</b> for your order <b>{ref}</b>. Follow that payment first. If it does not go through, you can pay here with this number in {minutes, plural, one {# minute} other {# minutes}} at most. |
| `heldLate` | <b>{amount}</b> sont déjà demandés au <b>{number}</b> pour votre commande <b>{ref}</b>. Suivez d’abord cet autre paiement. Ici, vos livres sont réservés jusqu’à {time} : il ne reste pas assez de temps pour attendre puis redemander à ce numéro. Payez avec un autre numéro{network, select, mtn { (MTN seulement)} other {}}, ou commandez de nouveau ces livres après {time}. | <b>{amount}</b> is already being requested from <b>{number}</b> for your order <b>{ref}</b>. Follow that payment first. Here, your books are reserved until {time}: there is not enough time left to wait and then ask this number again. Pay with another number{network, select, mtn { (MTN only)} other {}}, or order these books again after {time}. |

| Key (`orders.refused` and `errors`) | fr | en |
|---|---|---|
| `PAYMENT_DUPLICATE_WAIT` | Attendez quelques minutes avant de recommencer avec ce numéro, ou payez avec un autre. | Wait a few minutes before trying again with this number, or pay with another one. |
| `PAYMENT_DUPLICATE_CONFIRM` | Confirmez d’abord que vous voulez envoyer une nouvelle demande. | First confirm that you want to send a new request. |

Words that become false: `orders.payment.failure.reasons.DUPLICATE` (deleted, the screens above replace it); `journal.actions.PAYMENT_FAILED` → « Paiement non abouti » / “Payment not completed”; the API's descriptions of the 409. New: `journal.actions.PAYMENT_DUPLICATE_CONFIRMED` → « Nouvelle demande confirmée par le lecteur » / “New request confirmed by the reader”.

## Order of work

1. The rule and its table; the header in both providers.
2. The lock, `begin`, `collect`, `current`, journal, number limit, OpenAPI; e2e.
3. Web: what is shared (consent, countdown, answers), the screens, the overlays, the texts.
4. Browser check.

## Security Questions (for the STRICT review)

- Can the header leave without this order's own `600` for this number, before 5 minutes, or twice?
- Can two orders of one account each have a same request open, asked within 10 minutes, by any interleaving?
- Can any answer, word, delay or log tell a reader that another account asked the same number?
- Does a new operation still pass every guard of `begin`, and can the new lock deadlock?

## Test Plan

« Double »: `collect` replaced as in `payments-orange.e2e-spec.ts` (`answering`), one body per call. « Dated back »: the operation's `createdAt` / `settledAt` moved in the test's database.

| Criterion | Proof |
|---|---|
| 1 | web: words, clock with a wrong device clock, read on mount, `pageshow` and 0:00, no seconds in the server's props; e2e: `duplicate` after …6, and 100 s later |
| 2 | e2e …6, simulator: with and without `confirmDuplicate`; app clock moved by 10 minutes, same answer |
| 3 | e2e …6 dated back 5 min: 409, then confirmed up to `PAID`; `providers.spec.ts`: the exact header over a fake network, absent otherwise |
| 4 | e2e …0 with `confirmDuplicate`; double 600 (A), 403 through the job (B), 200 (A) |
| 5 | e2e: two calls at once on …6; double 600 then 600; double 600 then `ProviderUnreachable` |
| 6 | e2e, one reader and two orders of the same total: …0 left open, then …9 (`UNKNOWN`); order 2 with and without its own `600`; order 1 refused through the job (…3), order 2 goes |
| 7 | e2e: order 1 dated back 11 min; order 1 paid; the header's presence in both cases; `confirmOther` with the old state; 24 h + 1 min asks nothing |
| 8 | e2e: `Promise.all` on the two orders, 10 rounds, one `collect` each; two accounts: `other` null in body and details, the other ref nowhere in the answer |
| 9 | `duplicate-rule.spec.ts` table (hold left × wait × operator, 3 minutes late, odd `600`); e2e for the odd `600` with a double; web for both sentences |
| 10 | e2e: hold ended, then cancelled: `duplicate` null; web: Ended, no retry button |
| 11 | web: both 409 from the order page and the payment page; lost answers, with a new `600` read after |
| 12 | e2e, double: accepted then refused through the job, `600`, confirmed then refused through the job, one more accepted; the limit at its default |
| 13 | web: overlay with an Orange number; e2e: 422 without `consent` |
| 14 | web: each row of « Screens » in both languages, refused patterns (`600`, `MMGate`, `doublon`, `duplicate`, « opération »), focus after each change |
| 15 | `cdt`, outside verify, noted in tasks.md |

Also: the journal line holds neither number nor `msisdn`; `journal-kinds.spec.ts` and `cron-lock.spec.ts` stay green unchanged.

## Risks for the reviewer

- Nobody knows whether a refused request counts for the `600`, nor its exact length (MMGate question 17). If it does not, the Wait screen is rare and still right.
- Nobody knows how long an MTN request stays on the phone. Past 10 minutes the reader is asked, not stopped.
- The same books ordered again at another total (other delivery) are not caught, by MMGate nor by us.
- Two requests from two accounts to one phone are caught by MMGate only.
- No story changes an existing order’s total today (08-03 puts the fee in it at creation). The rule compares `amountXaf`, what was really asked, and must keep doing so.

## Acceptance Traceability

1. → `apps/web/__tests__/payment-duplicate.test.tsx::criterion 1: the amount, the number, another number at once, and the server’s time left whatever the phone’s clock says`; `apps/web/__tests__/payment-duplicate.test.tsx::criterion 1: the server’s render holds no seconds and no countdown; the page reads on mount, when shown again and at 0:00`; `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 1: the page is told the time left, on the server’s count, and that another number can pay`
2. → `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 2: during the 5 minutes, 409 with the seconds left, confirmed or not, whatever the app’s clock says: nothing written nor sent`
3. → `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 3: the 5 minutes over: 409 without the confirmation; confirmed: one operation with the header, one journal line, the order paid`; `apps/api/src/payments/provider/providers.spec.ts::sends X-MMGate-Confirm-Duplicate only when asked to, and only on a collection (story 08-11)`; `apps/web/__tests__/payment-duplicate.test.tsx::asks first; confirmed: sent with the yes, and the page follows the new request`
4. → `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 4: with no 600 before, or one for another number, the request leaves without the header; A, then B refused, then A: at once`
5. → `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 5: two tabs confirm at once: one operation, one header`; `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 5: a confirmed request answered 600 starts a new wait; one that times out is unknown and never sent again`
6. → `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 6: %s less than 10 minutes ago: 409 naming that order, confirmed or not, and nothing is written`; `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 6: with its own 600 too: the later end; order 1 refused: those 10 minutes no longer hold order 2, its own wait still does`; `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 6: order 1 refused and no 600 of its own: order 2 is asked at once`; `apps/web/__tests__/payment-duplicate.test.tsx::another order’s request: named, followed, and read every 30 s`
7. → `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 7: older than 10 minutes and not final: confirmed by name, without the header; with order 2’s own 600, with it`; `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 7: received less than 10 minutes ago: confirmed by name; what changed in between is asked again`; `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 7: asked more than 24 hours ago: no question`
8. → `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 8: two orders paid at the same moment: one operation is written and sent, the other call is a 409`; `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 8: another account’s request is never looked for nor mentioned, its MMGate refusal included`
9. → `apps/api/src/payments/duplicate-rule.spec.ts::%i ms of reservation, %i ms of wait, %s: %s`; `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 9: a 600 with fields we did not expect: no countdown, no confirmation until the reservation ends`; `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 9: a reservation too short for the wait: CLOSED; under 2 minutes, no other number either`; `apps/web/__tests__/payment-duplicate.test.tsx::criterion 9: CLOSED: no countdown, no « Payer quand même »; another number while there is time, else only to order again`
10. → `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 10: the order over or cancelled: no screen of a wait, and nothing left to confirm`; `apps/web/__tests__/payment-duplicate.test.tsx::criterion 10: the order over, the page open or reopened: said over, nothing charged, « Voir la commande » alone`; `apps/web/__tests__/payment-duplicate.test.tsx::criterion 10: a %s page left open when the reservation ends says the order is over`; `apps/web/__tests__/payment-duplicate.test.tsx::criterion 10: reopened on an ended order, nothing is read and nothing offered`
11. → ``apps/web/__tests__/payment-duplicate.test.tsx::criterion 11: an old tab: 409 with `here` shows what the API says now, no toast``; ``apps/web/__tests__/payment-duplicate.test.tsx::criterion 11: from the order page, %s with `here`: the payment page, no toast``; `apps/web/__tests__/payment-duplicate.test.tsx::criterion 11: from the order page, a lost answer and a new 600 read: the payment page, said unsure`; ``apps/web/__tests__/payment-duplicate.test.tsx::criterion 11: from the payment page, « another number » typed as the same one: the page shows what `current` says now``; `apps/web/__tests__/payment-duplicate.test.tsx::criterion 11: a lost answer, then a new 600 read: shown, and said unsure`
12. → `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 12: refused, then a 600, then a confirmation, with one number: a place is left for one more try`
13. → `apps/web/__tests__/payment-duplicate.test.tsx::criterion 13: Orange: the box is asked; without it the overlay stays and says so beside the box, nothing is sent`; `apps/api/test/payments-duplicate.e2e-spec.ts::criterion 13: an Orange number is confirmed only with the box ticked`
14. → `apps/web/__tests__/payment-duplicate.test.tsx::%s (/%s)`; `apps/web/__tests__/payment-duplicate.test.tsx::Held (/%s): its words, no code on it, and « Fermer » gives the focus back to « Payer »`; `apps/web/__tests__/payment-duplicate.test.tsx::the buttons stay the same elements from Wait to Ready to Closed, and keep the focus`; `apps/web/__tests__/payment-duplicate.test.tsx::when the focused element goes, the focus moves to the new title`; `apps/web/__tests__/payment-duplicate.test.tsx::an overlay closed by what the page reads leaves the focus on the new title`
15. → **outside verify**: no test proves it; browser check with `cdt` at 390 px and 1440 px, `/fr` and `/en` (tasks.md « Result »)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; no migration, no configuration. A `600` reads again « attendez quelques minutes »; two orders are again guarded by MMGate's check only. Journal lines stay, shown by their code.

## Review findings

### Round 1 — FAIL (money and security: Opus, PASS, 2 P3; situations: Sonnet, FAIL, 1 P1, 2 P2)

- [x] P1 `apps/web/components/payments/duplicate-screen.tsx:56-81` — the page reads once on arrival and never retries a failed read: WAIT stays without a countdown for good, READY never offers « Payer quand même » (criteria 1, 3, 10; proved by running) — fix: retry on the payment poll while no read has succeeded and the page is live (`useReadEvery(live && readAt === null, PAYMENT_POLL_MS, onRead)` in place of the single mount read), with a test whose first read fails, in WAIT and in READY.
  Fixed: the mount read is replaced by that retry; tests for WAIT, READY and an order ended meanwhile.
- [x] P2 `confirm-payment.tsx:103`, `pay-order.tsx:170` — Held promises « vous pourrez payer ici dans 10 minutes au plus » when this order's reservation ends before that — fix: the API says it in the 409's `details` (its own clock, never the phone's); the overlay then says another sentence: pay with another number, or order again after that time.
  Fixed: `payableAfterWait` in the 409 (database clock), `heldLate` when it is not `true`; e2e on the MTN and Orange minimums.
- [x] P2 `fr.json:2747`, `en.json:1117`, `duplicate-screen.tsx:85` — « La dernière demande … n'est pas passée : rien n'a été débité » reads as false when money was just received, or is being asked, from the same number for another order — fix: « pour cette commande » / « for this order », and name the other order when `other` is set.
  Fixed: `ready` speaks of this order; `alsoOpen` / `alsoReceived` name the other one on Ready, Closed and Wait.
- [x] P3 `pay-order.tsx:162-166` — a 409 followed by a failed read closes the overlay with no word — fix: say `checking.unreadable`.
  Fixed: the read asked after a 409 says its failure (`readNow(true)`); the page's own reads stay silent.
- [x] P3 `pay-order.tsx` — « Payer quand même » answered 409 CONFIRM with a new `other.state` closes the overlay and nothing on the page says what changed, though the plan's « States » says new words appear — fix: show them.
  Fixed: after the read, the Confirm overlay asks again with the order now named (or none).
- [x] P3 `duplicate-screen.tsx` — with a phone clock behind, a READY page left open never reads at the end of the reservation — fix: a delay from the server's values, not the phone's date.
  Fixed: counted from the new `duplicate.holdSecondsLeft` and the time of the read.
- [x] P3 `duplicate-screen.tsx:50` — `duplicate: null` with `orderEnded: false`, or an unknown step, says « Cette commande est terminée » — fix: ENDED only on `payment.orderEnded`.
  Fixed: else the « Not said » screen, which promises nothing and reads on.
- [x] P3 `apps/api/src/payments/payments.service.ts` `begin`/`collect` — the amount compared and journalled is read under the lock, the amount sent is read before it; equal today, not once 08-03 changes totals — fix: `begin` returns the amount, used for the intent, the operation and `collect`.
  Fixed: `begin` hands `amountXaf` to `collect`; e2e changes the total between the two reads (seen red with the old amount).
- [x] P3 `payment-duplicate.test.tsx` — tests stay green when: `aria-live` becomes `assertive`; « Payer quand même » is offered on the server render; the Orange box stays ticked from a previous opening; the English words change (criteria 1, 13, 14) — fix: assertions that fail for each.
  Fixed: one assertion each (polite region, server's render, box unticked on reopening, exact English words), each seen failing with the code broken.
- [~] P3 `settledAt` of money received uses the job's clock — kept: deliberate (P2-3 above); it can shorten a warning about another order, never charge one order twice.

### Round 2 — PASS (money and state, Opus; contract and proof, Sonnet)

- [x] P2 `operation-book.ts:123`, `payments.service.ts:152` — the database's time of a `600` has no test: with the app clock in its place, 91 e2e stay green — fix: fake `Date` at +10 min around the first `600`, expect `secondsLeft` 290..300; at −10 min the confirmed call is still 409 `…_WAIT`.
  Fixed: e2e with the app's clock 10 minutes ahead and behind; red with the app's clock in either line.
- [x] P3 `duplicate-screen.tsx` CLOSED — "not possible before then" is false when it comes from another order still OPEN (that one refused, the number works again) — fix: conditional words in that case.
  Fixed: `closedPendingTitle` and `closedPending` while the other request is `OPEN`.
- [x] P3 `heldLate`, `closedOther`, `orOther` — « un autre numéro » is refused (`PAYMENT_TOO_LATE`) for an Orange number when 2 to 4 minutes are left — fix: say an MTN number then.
  Fixed: « (MTN seulement) » once `orangeSecondsLeft` is 0.
- [x] P3 `pay-order.tsx` `held()` — when the read after a CONFIRM 409 fails, nothing reads again and the named order is never shown — fix: open the overlay from the 409's own `other`, or read again until one succeeds.
  Fixed: the failed read puts the page back to « not read », so it reads every 3 s until one succeeds, then names the order.
- [x] P3 `pay-order.tsx` `send()` — the wait counts from before the POST, so it is short by the time the POST took — fix: for `duplicate`, count from the answer (Orange's code keeps the early start).
  Fixed: an answer that holds a wait is counted from its arrival.
- [x] P3 `payments.service.ts` `begin`, `payAnyway` — an own refusal ignores the amount (same request = same number AND amount); unreachable until 08-03 changes totals — fix: compare the intent's amount with `current.totalXaf`, show the order's total.
  Fixed: same amount asked for, in `begin` and `current`; the overlay and the other order's sentences show the order's total.
- [x] P3 `payments.service.ts:130`, `:223` — no test that the journal line is in the same transaction, nor that an odd `600` keeps its number place — fix: a failing journal write leaves no operation; a limit test with an odd `600`.
  Fixed: two e2e; red with the journal line written after the transaction, and with an odd `600` giving its place back.
- [x] P3 web tests stay green without the stale-answer guard (`payment-view.tsx:129`, `:144`), the `Math.min(left, given)` cap (`duplicate-screen.tsx:57`), `withoutCode` for `duplicate` (`orders/[ref]/page.tsx:43`).
  Fixed: four tests, each seen red with its line removed.
- [x] P3 `duplicate-screen.tsx:85` — a READY page left open still offers « Payer quand même » under the operator's minimum (criterion 9) — fix: also read at the end of the reservation minus that minimum.
  Fixed: the page reads again when `askSecondsLeft` has passed.
- [x] P3 `en.json:1112`, `:1136`, criterion 1 of spec.md — "within N minutes" reads as a deadline — fix: "in N minutes at most".
  Fixed: « in N minutes at most », in en.json and criterion 1.
- [x] P3 `fr.json`, `en.json:3918` — « Paiement confirmé par le lecteur » can read as money received — fix: « Nouvelle demande confirmée par le lecteur ».
  Fixed: « Nouvelle demande confirmée par le lecteur » / “New request confirmed by the reader”.
- [x] P3 `spec.md` « The API » — add `payableAfterWait` and `holdSecondsLeft`.
  Fixed: with the two new counts and the 409's details.

### Round 3 — PASS (the round 2 fixes only, Opus)

- [x] P3 comments (`payments-duplicate.e2e-spec.ts:225`, `:484`, this plan) — they say 08-03 changes an order's total; its spec computes the fee at creation and never touches an existing order. The amount rule stays as a guard — fix: correct the words.
  Fixed: the two e2e comments and this plan say that no story changes an existing order’s total; the amount rule is a guard.
- [x] P3 `payment-view.tsx:130`, `:137` — after a 409, a tap's read overtaken by another read that fails says nothing — fix: a ref « a tap's read is owed », cleared by a successful read; any latest failed read while it is set shows the toast and sets `at` to null.
  Fixed: a ref holds the tap’s read until a read succeeds or its failure is told (told once).
- [x] P3 `duplicate-screen.tsx:93` — « (MTN seulement) » disappears after a failed tap read — fix: keep `orangeSecondsLeft: 0` when its count had ended.
  Fixed: a count that had ended is kept at 0 when the answer is marked out of date (`outOfDate`).
- [x] P3 `duplicate-screen.tsx:110` — « pour le moment » is said when this number can no longer pay — fix: pending words only when `askSecondsLeft` is not 0; keep that 0 in `withoutCode`.
  Fixed: pending words only while this number’s time is not over, counted on the page too; `withoutCode` keeps the 0.
- [x] P3 `payments.service.ts:122` — an odd `600` (a phone may have been asked) must keep its number whatever the amount — fix: the amount test on plain `600`s only, in `begin` and `current`.
  Fixed: `ownRefusal` takes whether the amount is the same, and ignores it for an odd `600`.
- [x] P3 step READY — « un autre numéro » without « MTN seulement » under 4 minutes leads to a refusal that says to order again, false for an MTN number — fix: the `network` words on Ready too.
  Fixed: Ready adds `orOther` with « (MTN seulement) » once Orange has no time left.
