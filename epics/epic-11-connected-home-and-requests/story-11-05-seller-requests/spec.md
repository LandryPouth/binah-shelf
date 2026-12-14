# Story 11-05 — « Demandes des lecteurs » côté boutique

## User Value

The shop sees what readers of its city could not find, the most wanted first. Books it already had in stock are marked with a green dot. It answers « Je l'ai » with its copy's condition, price and when it can have it. Then, with one tap, it puts the copy on sale, so the request comes true for everyone who wanted it.

**Must land first:** story 11-01.

## Requirements

- Data (migration): `RequestAnswer` gains:
  - `condition` (the listing conditions `NEW | VERY_GOOD | GOOD`, as in `packages/shared/src/listings.ts`);
  - `availability` `IN_SHOP | ORDER_7_DAYS | ORDER_15_DAYS`;
  - `bookId?`: the book the shop says it is, picked from the shared suggestions. This links an unlinked request (`BookRequest.bookId`) when the requester has not picked one.
- API `requests` (`ownApprovedShop`):
  - `GET /v1/seller/requests?tab=popular|mine-shelves|school|answered`:
    - `popular`: the city's `OPEN` requests by support count;
    - `mine-shelves`: those whose book the shop has ever listed (the green dot, « vous l'avez déjà eu en stock »), through `listings/public`;
    - `school`: those marked « Programme scolaire »;
    - `answered`: « Mes réponses · N ».

    Each row gives the support count, title, author, edition, note, « Budget ≤ 5 000 F », accepted condition, a suggested price, and « Vous avez répondu · 3 800 F ». The suggested price is the median of the book's in-stock offers, else the budget, rounded down to 100 F.
  - `POST /v1/seller/requests/{id}/answer { priceXaf, condition, availability, bookId? }`:
    - refused if the condition is not one the request accepts (422 `CONDITION_NOT_ACCEPTED`);
    - a price over budget is allowed and shown as such to the reader;
    - the notification of 11-01 now carries condition and availability.
  - The answer's « Mettre en vente »: the add-book form of epic 04 (`/seller/books/new`), prefilled with the book, the price and the condition. The photo is required (rule P4, owner decision 1). Publishing is the existing route. 11-04's sweep then marks the request found.
- Web `/seller/requests` (boards Vendeur-demandes, Vendeur-demandes-mobile):
  - « On cherche · Yaoundé · cette semaine », « Ce que les lecteurs n'ont pas trouvé. », the explainer;
  - the tabs « Les plus demandés », « Dans mes rayons · N », « Scolaire », « Mes réponses · N »;
  - each row with its count, facts and green dot, and « Je l'ai » opening the inline form: « État de votre exemplaire », « Votre prix » prefilled with the suggestion, « Disponible » (En rayon, tout de suite / Sur commande, sous 7 jours / Sur commande, sous 15 jours), « Envoyer aux N lecteurs », « Annuler »;
  - after sending, « Vous avez répondu · 3 800 F » and « Mettre en vente ».
- The add-book form (`/seller/books/new`, epic 04) gains an optional photo « Table des matières (si possible) » / « Table of contents (if possible) » (owner decision 5). A copy without it publishes as before; with it, the photo is stored with the copy's photos, marked as the table of contents, and shown last on the book page.
- The seller navigation shows « Demandes » with the count of new `OPEN` requests in the city since the shop's last visit (stored per shop).
- A shop can report a request (« Signaler »), which notifies the owner through the existing admin callback pattern. It never hides the request (owner decision 7).

### Update 13/12/2026 (see the epic's Revision)

- The table-of-contents photo is one of the copy's 1 to 6 images (epic 15's rule, a kept online cover counting as one), never a 7th, added in the « Photos » step of 15-06's studio; it is never the main photo unless the seller picks it (15-02).
- « Mettre en vente » opens 15-06's studio on a new draft prefilled with the book, the price and the condition (epic 15 lands before this story); the request is marked found when that draft is published.
- Where this spec says « the add-book form (`/seller/books/new`) », read « the studio of 15-06 ».
- The seller's « Signaler » on a request uses the existing admin callback pattern until epic 10's reports exist (decision 7).
- The answer route counts in 14-03's `perUserRequestAnswer`; texts in fr and en.

## Acceptance Criteria

- [x] Given Page 237 once listed « Le Monde s'effondre » and a Yaoundé request for it, when Page 237 opens « Dans mes rayons », then that request is there with the green dot; given Feuillets (never listed it), then it is not in Feuillets' tab.
- [x] Given a request « Neuf seulement », when Page 237 answers with condition `GOOD`, then 422 `CONDITION_NOT_ACCEPTED`; given `NEW` at 5 500 F « En rayon », then the requester's answer reads « Page 237 · Neuf · 5 500 F · En rayon ».
- [x] Given an unlinked request and Page 237 answering with `bookId` of « L'Aventure ambiguë », then the request is linked to that book and turns found when Page 237's copy is published (11-04's sweep).
- [x] Given « Mettre en vente », when tapped, then `/seller/books/new` opens with the book, price and condition filled, and publishing requires a photo.
- [x] Given the add-book form, when a seller adds a table-of-contents photo, then the copy publishes with it marked and the book page shows it last; given no such photo, then the copy publishes as before (the cover photo stays required).
- [x] Given a shop awaiting approval or a reader, when calling the seller routes, then 403; given another city's request id, then 404.
- [ ] Given `/seller/requests` at 390 px and 1440 px, when rendered with the seed, then it matches boards Vendeur-demandes and Vendeur-demandes-mobile. — *Web tests green; the real-browser pass at 390/1440 px is owed (cdt cannot reach Chrome, 14/12), see Result.*
- [x] Given a copy with 6 photos, when the seller adds a table-of-contents photo, then it is refused with the photo-limit code (no 7th image).

## Edge Cases

- The suggested price with no offer and no budget: no suggestion, an empty field.
- A shop answering after the request closed or was hidden → 404.
- The « Demandes » count ignores requests the shop already answered.

## UX

Boards Vendeur-demandes, Vendeur-demandes-mobile. shadcn `Tabs`, toggle chips, `Input`, `Button`. Rows, not cards.

## Out of Scope

The reader page (11-04); creating a listing without a photo (rule P4); making the table-of-contents photo required.
