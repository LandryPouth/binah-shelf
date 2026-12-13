# Story 09-03 — Code perdu, refusé ou bloqué

## User Value

A code that does not work must not block a handover forever, and must not open a way around it. The reader can get a new code from their order page (the old one stops working at once). Too many wrong tries lock the code for longer each time. When nothing else works (reader without their phone, shop suspended), the owner confirms the handover by hand, with a reason, and it is in the journal.

**Must land first:** 09-01.

## Requirements

- Reader: « Obtenir un nouveau code » on the order page while `READY_FOR_HANDOVER`: `POST /v1/orders/{ref}/handover-code/renew` → `handoverCodeGeneration + 1`, journal line `HANDOVER_CODE_RENEWED`; at most 3 renewals per order (409 `HANDOVER_CODE_RENEW_LIMIT`) and counted in 14-03's per-account limits. A renewal clears the current lock.
- Lock escalation (on 09-01's 5-per-15-min): after 3 locks on the same generation, the code is blocked until the reader renews it (423 `HANDOVER_CODE_BLOCKED`); the shop's page reads « Le client doit demander un nouveau code. ».
- Owner's manual confirmation: `POST /v1/admin/orders/{ref}/handover { reason }` (`@Roles('ADMIN')`, reason 10–300): `READY_FOR_HANDOVER → HANDED_OVER` with `handedOverBy = owner`, journal line `ORDER_HANDED_OVER_BY_ADMIN` with the reason. On the guichet: a search by order ref in « Litiges » (09-05) or, before 09-05, a minimal page `/admin/orders/{ref}`. The order pages then read « Remise confirmée par Binah Shelf ».
- The shop never gets a bypass, and the code is never shown to the shop or the owner.
- Texts fr and en; journal kinds added to `AUDIT_KINDS` (`moderation` → or a new `orders` kind, decided in plan.md).

## Acceptance Criteria

- [ ] Given a ready order, When the reader renews the code, Then the old code answers 422 and the new one is accepted, and one `HANDOVER_CODE_RENEWED` line exists.
- [ ] Given 3 renewals, When the reader asks a 4th, Then 409 and the code is unchanged.
- [ ] Given 3 locks on one generation, When the shop tries again (even the right code), Then 423 `HANDOVER_CODE_BLOCKED` until the reader renews.
- [ ] Given the owner confirms a ready order with « client sans téléphone, remise vue en boutique », When it runs, Then the order is `HANDED_OVER` by the owner, one `ORDER_HANDED_OVER_BY_ADMIN` line holds the reason, and both pages read « Remise confirmée par Binah Shelf ».
- [ ] Given a reader, a shop or the owner without a reason, When they call the admin route, Then 403 or 400 and nothing changes; no route ever returns the code to the shop or the owner.
- [ ] Given the reader's page and the admin page at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then shadcn components only, reason in an `AlertOverlay`.

## Edge Cases

- A renewal while the shop is typing: the shop's next try answers 422 and the page invites asking the new code.
- A shop suspended (epic 10) with ready orders: only the owner's confirmation can close them.

## UX

Boards: Suivi-mobile (renew link under the code), Admin-litige (row style for the owner's page). `AlertOverlay`, `Textarea`, Toast from `packages/ui`.

## Out of Scope

Sending the code by WhatsApp (09-02's question), a courier entering the code, cancelling the order (epic 08).
