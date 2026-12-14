# Story 17-03 — Le retour pour changement d'avis

## User Value

When the shop accepts convenience returns, a reader who changes their mind asks for it from the order page within the shop's window, brings the book back as received, and is refunded the book's price on reception. No dispute, no blame: it is the shop's own offer. The reader pays the trip (drop-off is free), and the money is held back from the shop's release while the return is open.

**Must land first:** 17-01, 17-02.

## Requirements

- « Retourner un livre » on a handed-over order whose `returnPolicy` is not `NONE`, within its days: books to tick, a reason from a short list for the shop's information only (« Je l'avais déjà », « Cadeau en double », « Ne me convient pas »), never asked to justify.
- The shop accepts automatically (its policy) unless the book was marked « exemplaire unique dédicacé » (not returnable, shown at sale); the reader gets the return code (17-01).
- Money: if the escrow is not released yet (< 24 h), the returned books' share stays held until reception; after release, the refund on reception goes through 08-07's debt rule (deducted from the shop's next payouts).
- Refund on reception: the book's price; the service fees are not refunded on a convenience return (Decisions of the epic), delivery never.

## Acceptance Criteria

- [ ] Given an order from a 7-day shop handed over 3 days ago, When Aïcha asks to return 1 book « Cadeau en double », Then a return is accepted, she gets a return code, and no reason is required beyond the list.
- [ ] Given the escrow not yet released, When the return is requested, Then that book's share stays held; When received, Then she is refunded the book's price and the rest is released.
- [ ] Given the escrow released, When the book is received, Then the shop's available balance is debited and she is refunded under 08-07's debt rule.
- [ ] Given a `NONE` shop or a request after the window, When she asks, Then the button is absent and the API answers 409 `RETURN_NOT_ALLOWED`.

## Edge Cases

- The reader never brings it: `EXPIRED` after 5 days, nothing refunded, nothing counted against her (epic 18 counts only bad faith decided by the owner).

## Out of Scope

Pickup by a courier (17-04); a book returned worse than received (17-05).
