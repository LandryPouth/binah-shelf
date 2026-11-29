# Story 06-02 — Filtrer et trier les résultats

## User Value

Among 38 copies of « Oyono », the reader keeps only the used ones in very good condition under 3 000 F in Yaoundé, or the school editions, in two taps. The counts show what each filter leaves before it is applied.

## Requirements

- The book reference gains the fields the boards show, in **one** migration:
  - `Book`: `rayon` (one of a fixed list, see the assumption below), `language` (`fr`, `en`, other ISO 639-1), `publisher`, `publishedYear`, `format` (`broché`, `poche`, `relié`), `pages`, `summary` (plain text, ≤ 1 200 characters). All nullable except `rayon` and `language`, which get a default for existing rows (`ROMANS`, `fr`);
  - `Store`: `city` (`Yaoundé`, `Douala`), default `Yaoundé` for existing rows;
  - `BookCondition` aligned on the five states of the technical brief §5.4: `NEW`, `LIKE_NEW`, `VERY_GOOD`, `GOOD`, `ACCEPTABLE`. Existing `FAIR` rows become `ACCEPTABLE`. Labels « Neuf », « Comme neuf », « Très bon état », « Bon état », « Acceptable » with the board's hint « · défauts décrits » on the last one;
  - the publisher joins the searched fields of 06-01.
- `GET /v1/search` accepts, all optional and validated:
  - `rayon` (one), `condition` (several), `priceMin` / `priceMax` (integer XAF, min ≤ max), `language`, `city`, `store` (a shop slug), `sort` (`relevance` default, `price-asc`, `price-desc`, `newest`);
  - returns **facets** for the current query: per rayon, per condition, per language, per city and per shop, the number of copies each value would leave with the other filters applied (the board's « Neuf 14 · Comme neuf 6 … »), and the price range of the results;
  - an unknown value (`condition=MINT`) is refused with `400 INVALID_FILTER`.
- `/search` (boards Recherche and Recherche-filtres-mobile):
  - desktop: the rayon chips (« Tout » first) above the results, and the filters column: État with counts, Prix (slider between the results' min and max), Langue, Ville, Boutique; « Effacer » per group; « Trier : pertinence » select;
  - mobile: « Filtres » with the number of active filters in the search bar opens the filter drawer of board Recherche-filtres-mobile; its foot button reads « Voir N exemplaires » with the live count; « Tout effacer »;
  - every filter lives in the address (`/search?q=oyono&condition=VERY_GOOD&priceMax=3000`): reload, back and share keep it;
  - a filter set with no result shows the empty state with « Effacer les filtres ».
- Filters « Livraison possible » and « Retrait possible » of the board are **not** shown: delivery modes do not exist before epic 07 (no filter without data).
- The seed gives every book its rayon, language and the board's details (publisher, year, format, pages, summary) where the boards have them, and spreads the five conditions and both cities.

Assumption (unconfirmed): the rayons are a fixed list in code, the chips of board Recherche: « Romans », « Scolaire », « Jeunesse », « Business & développement personnel », « BD & mangas », « Religion », plus « Essais & documents » for what fits none. One rayon per book. « En anglais » is the language filter, not a rayon. The list becomes editable by the admin in epic 10. Question to the human: is this the list, and is one rayon per book enough?

## Acceptance Criteria

- [ ] Given the migration on a database with epic 01's data, when it runs, then every existing book has a rayon and a language, every store a city, every `FAIR` listing is `ACCEPTABLE`, and no row is lost.
- [ ] Given `q=oyono&condition=VERY_GOOD&condition=GOOD&priceMax=3000`, when searched, then every item is in one of those conditions at 3 000 F or less, and the condition facet still counts every condition for `q=oyono` with the price filter applied.
- [ ] Given `rayon=SCOLAIRE`, when searched with no `q`, then only school books in stock come back, and `q` remains optional only when a filter is set (no filter and no `q` → 400 `INVALID_QUERY`).
- [ ] Given `condition=MINT`, or `priceMin=5000&priceMax=1000`, when searched, then the API answers 400 `INVALID_FILTER` with a French message.
- [ ] Given `sort=price-asc`, when searched, then prices never decrease along the items, across pages.
- [ ] Given `/search?q=oyono&condition=NEW` reloaded, when rendered at 1440 px, then the État group shows « Neuf » checked with its count and the results match; going back removes the filter.
- [ ] Given the filter drawer at 390 px, when two conditions are ticked, then the foot button shows the new count before applying, and « Filtres » shows the number of active filters.
- [ ] Given a filter set with no result, when rendered, then the empty state offers « Effacer les filtres », which returns to the query's results.

## Edge Cases

- A facet value with 0 copies under the other filters → shown disabled with 0, not hidden (the reader sees why).
- A single result → the price slider is not shown (no range).
- `store=<unknown slug>` → empty results, not an error.
- A summary longer than 1 200 characters in the seed → refused by the database constraint.

## UX

Boards: Recherche (chips, filters column, sort, count line), Recherche-mobile (search bar « Filtres »), Recherche-filtres-mobile. The drawer is the shared `Overlay` (Drawer ≤ 700 px). Slider, checkboxes, toggle group from `packages/ui`.

## Out of Scope

- Delivery and pickup filters (epic 07).
- Filters by seller rating or verified shop (epic 03 builds shops' profiles).
- Saved searches and alerts (epic 11).
