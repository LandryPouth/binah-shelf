# Story 03-05 — Les libraires et la page d'une boutique

## User Value

A visitor finds the bookshops on `/stores`, narrows them by city or by what they sell, and opens one: its name, where it is, what it says of itself, and its copies in stock, searchable within the shop. Only approved shops exist for them.

**Must land first:** story 03-01. Runs beside chain 03-02 → 03-04.

## Requirements

- API, new files in `shops` (public, no session):
  - `GET /v1/stores?city=&speciality=&condition=` → approved shops: slug, name, city, district, tagline, specialities, `inStock` (copies in stock) and `conditions` (has new / has used), sorted by name; counts per city for the chips. Copy counts come from the catalogue's seam (`in-stock-copies.ts` exposes a per-shop count through `catalog`'s exported service, or `shops` asks for it through an explicit interface — record the direction chosen, within the epic's boundaries);
  - `GET /v1/stores/{slug}` (03-01's) grows: tagline, address, specialities, activity type, `since` (approval month), `inStock`, `usedInStock`. Never the phone, the owner, the status or review notes.
- `/stores` (boards Libraires, Libraires-mobile): « N boutiques vérifiées », title « Les libraires », the board's sentence; chips « Toutes », « Yaoundé · N », « Douala · N », « Neuf », « Occasion », « Scolaire » (from specialities); one row per shop as on the board (initial tile, name, place, specialities, « N livres », the generated shelf of spines), opening `/stores/<slug>`; the closing call « Vous tenez une librairie ou un stand ? » → `/sell` with **10 %** (rule A1), not the board's 5 %.
- `/stores/[slug]` (boards Boutique, Boutique-mobile): header (initial, name, « Boutique vérifiée », « <activity type> · <district>, <city> · sur Binah Shelf depuis <mois année> », « Partager »); the « En stock » figure (« N livres, dont M d'occasion »); « Le rayon » with « Chercher dans la boutique » and the shop's copies in stock, reusing 06-01's listing card and 06-02's shop filter of `/v1/search`, « Afficher 20 livres de plus »; « À propos » with the tagline; « Retrait à la boutique » block with the address. Not shown, for lack of data: clips (Phase 2), « Suivre » (Phase 2), preparation delay, delivery and pickup prices (epic 07), hours (03-07 adds them), returns policy (epic 09).
- An approved shop with no copies yet: the page renders with « Pas encore de livres en rayon. » (board Etats), not a 404.
- SEO: `/stores/<slug>` has its title and description; a 404 for anything not approved.

## Acceptance Criteria

- [ ] Given 3 approved shops (2 in Yaoundé, 1 in Douala) and 1 pending, when `/stores` renders at 390 px and 1440 px, then it lists the 3, « Yaoundé · 2 », « Douala · 1 », matches boards Libraires and Libraires-mobile, and never the pending one.
- [ ] Given the chip « Occasion », when tapped, then only shops with a used copy in stock remain, and the URL keeps the filter.
- [ ] Given an approved shop with 25 copies in stock, when `/stores/<slug>` renders, then it matches boards Boutique and Boutique-mobile without the Phase 2 and epic 07 blocks, shows 20 copies and « Afficher 20 livres de plus », and « Chercher dans la boutique » narrows them.
- [ ] Given any public store response, when inspected, then it holds no phone, owner, status or review note.
- [ ] Given an approved shop with no copies, when its page renders, then the empty state shows and the page answers 200.

## Edge Cases

- A slug of a refused or pending shop → 404, same body as unknown.
- A shop approved then its owner's account deleted → still public (the shop is not the account); recorded for epic 10.
- Long names and taglines wrap at 390 px without overflow.

## UX

Boards Libraires, Libraires-mobile, Boutique, Boutique-mobile, Etats. The home's « Toutes les boutiques → » (06-04) now lands on a real page.

## Out of Scope

- Map (Phase 2), follow (Phase 2), ratings and reviews, delivery modes (epic 07), hours (03-07).
