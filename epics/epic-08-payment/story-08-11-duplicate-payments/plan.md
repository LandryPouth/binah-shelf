# Plan — Story 08-11

## Implementation Context

Files:
- API `apps/api/src/payments`: `payments.service.ts` (`begin`, `collect`, `current`), `payment-state.ts` (the wait), `payments.dto.ts`, `payments.controller.ts`, `provider/{payment-provider,mmgate.provider,simulated.provider}.ts` (`confirmDuplicate` on the request); `error-codes.ts` and `packages/shared/src/errors.ts`; `packages/shared/src/audit.ts` and `admin/journal-kinds.ts`; OpenAPI regenerated;
- web: `components/payments/{payment-view,pay-order}.tsx`, new `components/payments/duplicate-wait.tsx`, `lib/payments.ts`, `messages/{fr,en}.json`;
- tests: `payment-state.spec.ts`, `provider/providers.spec.ts` (the header), `test/payments-duplicate.e2e-spec.ts`, web `__tests__/payment-duplicate.test.tsx`.

Search anchors: `begin`, `giveBack`, `duplicate`, `failure.reasons.DUPLICATE`, `AlertOverlay`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a second open operation; a column for the wait; the header on any path but a confirmed one.

## Decisions

« Assumption (owner absent) » on 30/12/2026, except the first.

- **Owner decision 10 (14/12/2026) is kept whole**: 5 minutes, then a confirmation.
- **Why the confirmation stays**, the simpler rule being « wait until MMGate accepts again »: that takes about 10 minutes (study §4.1) of a 15-minute reservation. With Orange, which needs 4 minutes left, a reader refused after the first minute could never retry this order with her number; with MTN, after about the third. One wrong digit would cost her the order.
- **It cannot charge this order twice**: at most one operation is open, and none is sent while another is open, unknown, under review or paid. What it can do is pay a second order; that is what the overlay asks about.
- **No column.** The latest operation already says « duplicate » and when; the intent holds its number, and the amount is the order's, which never changes. A new operation makes that record the past, so a confirmation serves once.
- No upper limit on a confirmation's age: the reservation, 15 minutes, is one.
- `confirmDuplicate` without a `600` is ignored, not refused: one code fewer, and the safe result.
- `PAYMENT_FAILED` keeps its action for a `600`; its label becomes « Paiement non abouti », the cause already says « Doublon probable ».

## Design

`begin`, once the intent is locked and no operation is open or paid: read the latest operation and the intent's number **before** the update that overwrites it; compare with `databaseNow`. Refusals throw before `numbers.take`. `begin` answers the operation's id, whether to send the header, and how to give the number's place back when the answer is `duplicate`.

| Screen | Must show |
|---|---|
| Wait | `duplicate.title`, `duplicate.wait`, the countdown from `secondsLeft`; « Payer avec un autre numéro » (the sheet, number empty); « Voir la commande » |
| Wait over | `duplicate.title`, `duplicate.ready`; « Payer quand même » (the overlay); « Payer avec un autre numéro »; « Voir la commande » |
| Overlay | `duplicate.confirmTitle`, `duplicate.confirmText`; for Orange, 08-02's checkbox, the confirm button disabled until ticked; « Annuler », « Payer {total} » |
| Too short | `duplicate.title`, `duplicate.tooLate`; « Payer avec un autre numéro »; « Voir la commande » |

| Key (`orders.payment`) | fr | en |
|---|---|---|
| `duplicate.title` | Ce numéro vient déjà d’être sollicité. | This number was just asked already. |
| `duplicate.wait` | Une demande du même montant a été envoyée à ce numéro il y a peu. Cette fois, rien n’a été débité. Attendez avant de recommencer, ou payez tout de suite avec un autre numéro. | A request for the same amount was sent to this number a short while ago. This time, nothing was charged. Wait before trying again, or pay now with another number. |
| `duplicate.left` | avant de pouvoir recommencer | before you can try again |
| `duplicate.ready` | Vous pouvez recommencer avec ce numéro. Cette fois, rien n’a été débité. | You can try again with this number. This time, nothing was charged. |
| `duplicate.anyway` | Payer quand même | Pay anyway |
| `duplicate.other` | Payer avec un autre numéro | Pay with another number |
| `duplicate.confirmTitle` | Envoyer une nouvelle demande ? | Send a new request? |
| `duplicate.confirmText` | Une demande du même montant a été envoyée à ce numéro il y a peu. Si vous l’avez déjà validée pour ces livres, ne confirmez pas : vous paieriez deux fois. | A request for the same amount was sent to this number a short while ago. If you already approved it for these books, do not confirm: you would pay twice. |
| `duplicate.tooLate` | La réservation de vos livres se termine trop tôt pour recommencer avec ce numéro. Payez avec un autre numéro, ou commandez de nouveau après {time}. | Your books’ reservation ends too soon to try again with this number. Pay with another number, or order again after {time}. |
| `refused.PAYMENT_DUPLICATE_WAIT` (and `errors`) | Attendez quelques minutes avant de recommencer avec ce numéro. | Wait a few minutes before trying again with this number. |
| `refused.PAYMENT_DUPLICATE_CONFIRM` (and `errors`) | Confirmez d’abord que vous voulez envoyer une nouvelle demande. | First confirm that you want to send a new request. |

Words that become false: `failure.reasons.DUPLICATE` (deleted, the screens above replace it); `journal.actions.PAYMENT_FAILED` → « Paiement non abouti » / “Payment not completed”; the API descriptions of the 409. New: `journal.actions.PAYMENT_DUPLICATE_CONFIRMED` → « Nouvelle demande confirmée malgré un doublon probable » / “New request confirmed despite a probable duplicate”.

## Order of work

1. The wait (pure) and its table; the header in both providers.
2. `begin` and `current`; journal; number limit; OpenAPI; e2e.
3. Web screens and texts; browser check.

## Security Questions (for the STRICT review)

- Can the header leave without a `600` for this number, before 5 minutes, or twice?
- Does a new operation still pass every guard of `begin`?

## Test Plan

e2e for 1 to 5, 7 and 8 (a provider double that answers 403, then 600, then accepts: the real sequence of a mistyped code); unit for `canRetry` (6) and the header; web for the screens (1, 3, 6, 8); `cdt` for 9.

## Risks for the reviewer

- Nobody knows whether a refused request counts for the `600`, nor its exact length (MMGate question 17). If it does not, this screen is rare and still right.

## Acceptance Traceability

1.
2.
3.
4.
5.
6.
7.
8.
9.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; no migration. A `600` reads again « attendez quelques minutes ».
