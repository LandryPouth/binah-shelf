# Story 17-02 — La politique de retour de la boutique

## User Value

Some shops want to accept returns when a reader changes their mind (a gift, a duplicate), others cannot. Each shop states its policy once — no convenience returns, or within 3, 7 or 14 days, book as received — and the reader sees it on the offer and at checkout before paying. The policy is copied on the order, so it never changes after the sale.

## Requirements

- `Store.returnPolicy` (`NONE | DAYS_3 | DAYS_7 | DAYS_14`, default `NONE`), set in « Réglages » (board Vendeur-reglages), journaled; `Order.returnPolicy` copied at creation (as 08-03 copies the rates).
- Shown: on each offer of the book page (« Retour accepté sous 7 jours » / nothing when `NONE`), on the storefront, and at checkout above « Payer ».
- Shop-fault reasons (09-04) are never limited by this policy.

## Acceptance Criteria

- [ ] Given Page 237 choosing « 7 jours », When a reader views its offers and checks out, Then « Retour accepté sous 7 jours » shows, and the order copies `DAYS_7`.
- [ ] Given the shop changing to « Aucun » after the sale, When the reader reads her order, Then her order still says 7 days.
- [ ] Given another shop or a reader, When they call the policy route, Then 403.
- [ ] Given the policy screens at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they use shadcn components only.

## Edge Cases

- A policy longer than the escrow release (24 h): a return after release goes through 17-03's debt rule.

## Out of Scope

The return itself (17-03); restocking fees (not planned).
