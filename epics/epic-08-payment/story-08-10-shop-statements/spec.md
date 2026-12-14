# Story 08-10 — Les relevés de la boutique

## User Value

A shop owner wants to know, on his phone, what he will receive and when: money held for orders not yet handed over or within 24 h, money available for tomorrow's 10:00 payout, what was paid and when, and, if a refund happened after payment, what he owes (« À rembourser »). Each line points to its order.

**Must land first:** 08-04 and 08-06; 08-07 for the « À rembourser » line.

## Requirements

- `GET /v1/seller/statements?cursor` (`ownApprovedOrSuspendedShop`): summary (held, available, owed, next payout time and amount or the reason there is none: « moins de 500 F », « numéro de versement à vérifier », « versements suspendus »), and lines (date, order ref, kind: « Commande remise », « Libération », « Versement », « Remboursement », « Dette couverte », amount, running balance), from `ledger/public` read-only.
- Board Vendeur-releves(-mobile): the three figures on top, « Prochain versement : demain 10 h · 14 000 F », then the lines; a negative available balance reads « À rembourser : 3 000 F — déduit de vos prochaines ventes ».
- Per order on the parcel page: « Pour vous : 14 000 F · libéré le … · versé le … ».

## Acceptance Criteria

- [ ] Given Page 237 with one order held, one released and one paid out, When it opens « Relevés », Then it sees held, available and paid out amounts matching the ledger, and the next payout line.
- [ ] Given a refund after payout leaving −3 000 F, When it opens « Relevés », Then it reads « À rembourser : 3 000 F » and no next payout.
- [ ] Given another shop or a reader, When they call the statements route, Then 403/404.
- [ ] Given « Relevés » at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then it matches boards Vendeur-releves and Vendeur-releves-mobile with shadcn components only.

## Edge Cases

- No payout number: the next-payout line says so with a link to « Versements ».
- Long history: cursor pagination, 30 lines a page.

## UX

Boards Vendeur-releves, Vendeur-releves-mobile. No cards; rows and figures.

## Out of Scope

Exports and invoices.
