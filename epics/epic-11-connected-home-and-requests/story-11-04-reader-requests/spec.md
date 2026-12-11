# Story 11-04 — « On cherche… » : la page des demandes du lecteur

## User Value

The reader asks for exactly the book they want: author, edition, the condition they accept, their budget, and a cover photo if they have one. They can see what others are looking for and add « moi aussi ». The request comes true by itself when a shop puts the book on sale. Nobody sees the reader's name.

**Must land first:** story 11-01.

## Requirements

- Data (migration):
  - `BookRequest` gains:
    - `author?` (≤ 80), `details?` (edition, ISBN, note ≤ 160), `acceptedCondition` `NEW_ONLY | USED | ANY`, `budgetXaf?` (500–200 000), `photoId?` (a request cover photo, same pipeline and limits as listing photos), `bookId?` (set when the reader picked a suggestion or a shop's answer linked it), `school` (boolean, « Programme scolaire »), `foundAt?`, `hiddenAt?` (owner);
    - `supportCount` kept by the writes.
  - `RequestSupport(requestId, userId, createdAt)`, unique: « moi aussi ».
- API `requests`:
  - `GET /v1/requests?tab=popular|recent|found&city=&cursor=` (public, anonymous): title, author, city, relative date, accepted condition, budget, « Programme scolaire », support count, and when found « Trouvé chez Kiosque Mokolo · Bon état · 2 500 F » or « Trouvé chez 2 boutiques · dès 3 000 F ». Never a user id, a name or a photo uploader;
  - `GET /v1/requests/mine` adds the tab « Mes demandes · N », and the requests the reader supports;
  - `POST /v1/requests` takes the full form, at most 10 open requests per reader (409 `TOO_MANY_OPEN_REQUESTS`; owner decision 7);
  - `POST /v1/requests/{id}/support` and `DELETE …/support`: idempotent, never on one's own request;
  - book suggestions while typing, from the shared search (`catalog/public` `readSearchQuery` and the existing suggestion route of story 04-07), never a home-made `includes()`. If a suggested book already has an in-stock offer, the form shows « Il est déjà en vente : voir » instead of publishing.
- Life of a request:
  - `OPEN` for 60 days, then `CLOSED` by a daily sweep;
  - `FOUND` when its `bookId` has an in-stock offer in its city that suits its condition and budget, checked by a sweep every 10 minutes through `catalog/public` `hasStock` / book offers, never by `listings` calling `requests`;
  - at `FOUND`, the requester and every supporter get `REQUEST_FOUND` through `notify()` (consent and kinds of 11-03; the kind is `REQUEST_ANSWERED`'s preference « Réponses à mes demandes »).
- Owner moderation, after the fact (decision 7): `POST /v1/admin/requests/{id}/hide` (`@Roles(ADMIN)`, audited through `audit/public`) hides a request everywhere. There is no queue.
- Web `/requests` (boards Demande, Demande-mobile):
  - eyebrow « Demandes des lecteurs », title « On cherche… », the intro line;
  - the form: « Titre du livre », « Auteur (si vous le connaissez) », « Édition, ISBN ou précision (facultatif) », « État accepté » (Neuf seulement / Occasion / Peu importe), « Ville » chips, « Budget max FCFA », « Une photo de la couverture ? », the WhatsApp line (11-03 when landed, otherwise hidden), « Publier ma demande », the privacy line;
  - the tabs « Les plus demandés », « Récentes », « Trouvés · N », « Mes demandes · N »;
  - the rows with « moi aussi / vous aussi », « En recherche / Trouvé », and the footnote « Une demande reste ouverte 60 jours… »;
  - on a phone, the form opens in a drawer from « Demander un livre ».

## Acceptance Criteria

- [ ] Given Aïcha publishes « Le Pauvre Christ de Bomba », Mongo Beti, Occasion, Douala, ≤ 4 000 F, when anyone opens `/requests`, then the row shows those facts and never her name; given her 11th open request, then 409 `TOO_MANY_OPEN_REQUESTS`.
- [ ] Given Paul taps « moi aussi » twice, then the count rises once and his row reads « vous aussi »; given Aïcha on her own request, then 409.
- [ ] Given Aïcha's request linked to « Le Monde s'effondre », Yaoundé, Occasion OK, ≤ 6 000 F, when Page 237 publishes an in-stock copy in good condition at 5 500 F, then after the sweep the request is `FOUND`, it reads « Trouvé chez Page 237 · Bon état · 5 500 F », and Aïcha and her supporters each get one `REQUEST_FOUND`; given a copy at 7 000 F, then it stays `OPEN`.
- [ ] Given a request created 61 days ago, when the daily sweep runs, then it is `CLOSED` and leaves « Les plus demandés ».
- [ ] Given the owner hides a request, then it disappears from every list, and an audit entry names the owner and the reason; given a reader calling the route, then 403.
- [ ] Given `/requests` at 390 px and 1440 px, when rendered with the seed, then it matches boards Demande and Demande-mobile.

## Edge Cases

- A request with no `bookId`: it never turns `FOUND` by itself. A shop's answer can link it (11-05).
- The photo: same type, size and moderation as listing photos. It is deleted with the request, or when the request is cleaned up after closing.
- A supporter who deletes their account: their support goes, and the count drops.
- 60 days counted in UTC; the date shown in Douala time.

## UX

Boards Demande, Demande-mobile, Etats. shadcn `Tabs`, toggle chips, `Input`, `Overlay`, `EmptyState`. Rows, not cards.

## Out of Scope

The shop side (11-05); notifications settings (11-03); a request moderation queue (epic 10).
