# Story 17-04 — Retour par livreur, et qui paie

## User Value

Not every reader can cross Yaoundé to bring a book back. The shop that delivers (07-08) can also fetch it, at its own district price. Who pays is simple and shown before confirming: the shop when the return is its fault (wrong, damaged, missing), the reader when it is a change of mind — deducted from the refund, never more than it.

**Must land first:** 17-01, 17-03; epic 07's district prices (07-08).

## Requirements

- Return mode choice when the shop delivers in the reader's district: « Je rapporte le livre » (free) or « La boutique vient le chercher (1 000 F) »; the price is the shop's own delivery zone price, copied on the return.
- Payer: `SHOP` for shop-fault reasons (the shop bears the trip; nothing deducted); `READER` for convenience returns: the trip is deducted from the refund (capped at the refund; if the trip costs more than the book, the option is not offered).
- The shop's courier enters the return code at pickup (17-01's route, mode `PICKUP`).

## Acceptance Criteria

- [ ] Given a convenience return of a 3 000 F book and a 1 000 F zone, When Aïcha picks « La boutique vient le chercher », Then she sees « Remboursé : 2 000 F » before confirming, and receives 2 000 F on reception.
- [ ] Given a damaged book (shop fault), When a pickup is chosen, Then she is refunded in full and the shop bears the trip.
- [ ] Given a trip price above the book's price, When she returns a convenience book, Then the pickup option is not offered.

## Edge Cases

- A shop without delivery to her district: only drop-off.

## Out of Scope

A delivery network or courier accounts (no-go since 07-08).
