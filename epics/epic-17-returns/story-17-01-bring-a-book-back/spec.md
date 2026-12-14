# Story 17-01 — Rapporter un livre à la boutique

## User Value

Today (epic 08) a reader refunded for a damaged or wrong book keeps it, and the shop loses the copy. With returns, the reader brings the book back to the shop's counter, the shop checks it in with a code, the copy goes back into its stock, and the refund leaves at that moment. This is the walking skeleton: one book, one return by drop-off, one refund on reception.

**Must land first:** epic 08 (08-07 refunds, 08-04 escrow), 09-04/09-05 (dispute outcomes), epic 05 (stock movements).

## Requirements

- New module `apps/api/src/returns` (epic Boundaries): `ReturnRequest` (`orderId`, `itemIds`, `origin` `DISPUTE | CONVENIENCE` (17-03), `disputeId?`, `mode` `DROP_AT_SHOP | PICKUP` (17-04), `status` `REQUESTED → ACCEPTED → IN_TRANSIT → RECEIVED → REFUNDED | REFUSED | EXPIRED`, `returnBy`, `createdAt`), `ReturnCodeAttempt`.
- From a dispute: when the shop agrees to refund (09-04 « Rembourser ») it may tick « Je reprends le livre » → a `ReturnRequest` (`DISPUTE`, `DROP_AT_SHOP`); the refund of those books then waits for reception (08-07 `Refund.status = AWAITING_RETURN`) instead of leaving at once.
- Return code: the reader's order page shows a 4-digit return code (HMAC as 09-01, own generation, never shown to the shop); at the counter the shop types it on the parcel page → `RECEIVED`, `receivedAt`, journal `RETURN_RECEIVED`; same attempt limit as 09-01.
- On `RECEIVED`: a stock movement `RETURN` (+quantity) on the listing if it still exists (else « exemplaire archivé », no stock), and 08-07's refund is queued.
- Deadline: the reader has 5 days (`RETURN_DROP_DAYS`) to bring it; past it → `EXPIRED`: on a shop-fault reason (wrong, damaged, missing) the refund leaves anyway; on a convenience return (17-03) nothing is refunded.

## Acceptance Criteria

- [ ] Given Aïcha's dispute on 1 damaged book and Page 237 agreeing to refund with « Je reprends le livre », When she opens her order, Then she sees a return code and « Rapportez le livre à la boutique avant le 20 déc. », and no refund has left.
- [ ] Given she brings it and Page 237 types the right code, When validated, Then the return is `RECEIVED`, one `RETURN` stock movement adds the copy back, the refund is queued, and one journal line exists.
- [ ] Given a wrong code 5 times in 15 minutes, When typed, Then the return code locks as 09-01's does.
- [ ] Given 5 days without drop-off on a shop-fault reason, When the job runs, Then the refund leaves anyway and the return is `EXPIRED`.
- [ ] Given another shop or reader, When they call the return routes, Then 403/404.
- [ ] Given the reader's and shop's return screens at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they follow boards Suivi-mobile and Vendeur-remise-mobile with shadcn components only.

## Edge Cases

- The listing was deleted: the return is still received, no stock movement, a journal note.
- Several books, one returned: only that line.

## Out of Scope

Convenience returns (17-03), pickups and who pays (17-04), condition at reception (17-05).
