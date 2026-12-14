# Story 08-08 — Confiance à la boutique

## User Value

A reader who has bought three times from Page 237 without a problem can say « Je fais confiance à cette boutique »: from then on, the shop's money is released as soon as she gives the code, and paid at the next 10:00 batch, instead of 24 hours later (owner decision 4). It rewards good shops with faster money and costs the reader nothing but the 24-hour safety, which the message says plainly. The owner controls it with one switch: Off, partner shops only, or every shop.

**Must land first:** 08-04 (release rule), 08-06 (batch); 09-04 and 09-05 (dispute outcomes against the shop).

## Requirements

- `ShopTrust` (in `payments`): `buyerId`, `storeId`, `enabledAt`, `disabledAt?`, `disabledReason?` (`READER | DISPUTE_LOST | SWITCH`); `Store.partner` (bool, set by the admin, journaled) through `shops/public`; `TrustSwitch` history (`OFF | PARTNERS | ALL`, reason, admin) — **OFF at launch** unless the owner sets it.
- Eligibility (server, `trustEligibility(buyerId, storeId)`): switch allows the shop (PARTNERS: `partner`; ALL: any); shop approved ≥ 2 months (`approvedAt`); ≥ 3 orders of this reader at this shop `HANDED_OVER` with no dispute decided against the shop between them; no dispute currently open between them.
- Reader: on an eligible shop's order page and storefront, « Faire confiance à cette boutique » → `AlertOverlay`: « Le paiement part vers la boutique dès que vous donnez le code. Un litige reste possible ; un remboursement viendra alors de la boutique. » « Activer » / « Annuler ». « Ne plus faire confiance » any time (immediate, for orders not yet handed over).
- Effect: 08-04's release job treats an order of a trusted pair handed over while trust was on as releasable at `handedOverAt` (no 24 h); money joins the next 10:00 batch (never an immediate payout).
- Suspension: while a dispute between them is open, the effect is off (the 24 h rule applies to handovers then); loss: a dispute between them decided against the shop → `disabledAt`, reason `DISPUTE_LOST`, reader told; the switch moved to OFF stops the effect for everyone (history kept).
- Admin « Réglages » shows the switch (3 positions, reason, journal `TRUST_SWITCH_CHANGED`) and « Partenaire » on a shop's guichet page (journal `SHOP_PARTNER_SET`).

## Acceptance Criteria

- [ ] Given the switch on ALL, Page 237 approved 3 months ago and Aïcha's 3 handed-over orders without a lost dispute, When she opens Page 237's storefront, Then she can turn trust on after the activation message, and one `ShopTrust` row exists.
- [ ] Given a shop approved 6 weeks ago, or only 2 handed-over orders, or the switch OFF, or PARTNERS with a non-partner shop, When she looks, Then the option is not offered and the API refuses it (409 `TRUST_NOT_ELIGIBLE` with the reason).
- [ ] Given trust on, When Aïcha gives the code, Then the order is released at once and its money is in the next 10:00 batch, not paid immediately.
- [ ] Given a dispute open between them, When a new order is handed over, Then it is released 24 h later as usual; When a dispute is decided against the shop, Then trust is off with reason `DISPUTE_LOST` and she is told.
- [ ] Given she turns trust off, When her next order is handed over, Then the 24 h rule applies.
- [ ] Given the owner changing the switch or a shop's partner flag, When saved, Then one journal line holds before/after and the reason; a reader or shop calling these routes gets 403.
- [ ] Given the option and the overlay at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they use shadcn components only and the message reads as specified.

## Edge Cases

- The switch moves to PARTNERS and the shop is not partner: existing trust rows stay, without effect, and resume if it comes back.
- An order handed over before trust was turned on keeps the 24 h rule.
- A shop suspended (10-03): no effect; payouts held as 08-06.

## UX

Storefront and order page entry, `Switch`/`Button`, `AlertOverlay`. Admin: `RadioGroup` for the switch.

## Out of Scope

Trust tied to a reputation level (epic 18); trust for a whole shop decided by the owner.
