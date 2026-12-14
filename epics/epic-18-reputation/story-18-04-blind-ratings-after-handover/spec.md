# Story 18-04 — Les avis à l'aveugle après la remise

## User Value

After a handover, the reader rates the shop (stars, tags such as « Bien emballé », « À l'heure », « Conforme à l'annonce », and a short comment shown on the storefront), and the shop rates the reader (tags only: « À l'heure », « Courtois »; « Comportement inacceptable » is a report, not a rating). Both are blind, so neither is a reprisal, as in bethl 40-01/40-02. Ratings are a separate signal from the facts of 18-01: never melted into the level.

**Must land first:** 18-01.

## Requirements

- One rating per side per order, within 7 days of handover; published when both have rated or the window closes; one rating counts per (reader, shop) pair over 90 days (bethl 66-07).
- Shop stars shown only from 3 distinct raters; smoothed mean (prior 4.0 × 5, bethl `STARS_PRIOR_*`).
- Reader's received tags shown to the reader only from 3 distinct shops.
- Comments pass 14-02's text guard; the shop may answer once, publicly.

## Acceptance Criteria

- [ ] Given Aïcha and Page 237 after a handover, When Aïcha rates and Page 237 has not, Then nothing is published until Page 237 rates or 7 days pass.
- [ ] Given a shop with 2 raters, When its storefront renders, Then no stars are shown.
- [ ] Given a comment with a phone number, When sent, Then the text guard refuses it.

## Edge Cases

- A rating on an order later refunded in full: kept, marked « commande remboursée ».

## Out of Scope

Ranking by stars (18-03 uses levels, not stars).
