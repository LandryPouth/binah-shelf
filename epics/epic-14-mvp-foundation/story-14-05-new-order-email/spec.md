# Story 14-05 — Le libraire reçoit un email à chaque commande payée

## User Value

A shop owner learns of a new paid order within a minute, by email, without keeping « Vos colis » open: the order ref, the books, the mode (delivery or pickup), the total and the deadline to accept, with a button to the parcel. The pilot's first orders are not missed while WhatsApp notifications wait for epic 11.

**Must land first:** epic 07 (stories 07-06 `markPaid` and « Vos colis »).

## Requirements

- When an order moves to `PAID` (07-06's `markPaid`, through `orders/order-transitions.ts`), the shop owner gets one email, through binah's mail module (`apps/api/src/common/mail`: `MailSender`, `composeMail`, `webLink`, `deliver-later`), sent after the transaction commits (never inside it, never blocking `markPaid`).
- Content (`templates.ts`), in the owner's language (`User.locale`, story 12-01; French when unset):
  - subject « Nouvelle commande BNH-… · 2 livres · 14 000 F » / « New order BNH-… · 2 books · 14,000 F »;
  - line: titles (up to 3, then « et N autres »), mode and district or « Retrait à la boutique », total, « à accepter avant 16 h 30 » (07-06's deadline);
  - button « Voir le colis » → `/seller/orders/<ref>` (through `webLink`, locale-prefixed after 12-01).
  - no buyer phone or address in the email (they stay behind the seller's session).
- Idempotent: one email per order, even if `markPaid` is called twice (keyed on the order id, e.g. a `notifiedAt` check in the same conditional update — no new table unless needed; Decision).
- Dev: the dev mail adapter prints it (as for password reset).
- A preference to turn it off is out of scope (always on for the pilot).

## Acceptance Criteria

- [x] Given a `PENDING_PAYMENT` order of Page 237, when `markPaid` runs, then the owner of Page 237 receives exactly one email with the ref, titles, mode, total, deadline and the « Voir le colis » link; when `markPaid` runs again, then no second email.
- [x] Given the mail sender failing, when `markPaid` runs, then the order is still `PAID` and the failure is logged (and reported if 14-01 landed).
- [x] Given an owner with `locale = en`, when the email is built, then subject and body are in English with `/en/seller/orders/<ref>`; given no locale, then French.
- [x] Given the email body, when inspected, then it contains neither the buyer's phone nor their address.

## Edge Cases

- An order expired or cancelled before payment sends nothing.
- A shop whose owner account is deleted (anonymised): no email, logged.

## UX

Same mail layout as the password-reset email (`composeMail`).

## Out of Scope

WhatsApp / SMS notification (epic 11 outbox); buyer emails (order confirmation, epic 08 with payment); notification preferences.
