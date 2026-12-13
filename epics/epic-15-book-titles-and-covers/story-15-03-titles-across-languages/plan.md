# Plan — Story 15-03

## Implementation Context

- Execution mode: `STANDARD` (migration, search ranking, writes by sellers that readers' search reads). TDD for the ranking tiers and weights, the auto-match on title and author, the withdrawal cleanup and the tombstone.
- Targets:
  - **Migration `book_title_alias`:**
    - tables `BookTitleAlias` and `BookTitleAliasClaim`, enums, CHECKs, generated `searchTitle` and its GIN `gin_trgm_ops` index;
    - FK `linkedBookId` `ON DELETE SET NULL`; claims `ON DELETE CASCADE` with their listing;
    - rollback file and its test.
  - **API, `catalog`:**
    - `title-aliases/`: the service (create with the checks, claim, match on title and author, withdraw cleanup, remove). It exports one `createAlias(tx, …)` that 15-05's job will call; no outbound call here;
    - `search.service.ts`: the match CTE, the weights and the rank (the second story to land after 15-01 merges `develop` first);
    - `suggest`;
    - the book page DTO;
    - `BookCardDto.matchedAlias`.
  - **API, `listings`:** the create and edit bodies gain `otherTitle: { title, language } | null`; listings call `catalog`'s exported function, never its tables; withdrawal and deletion call the cleanup in the same transaction.
  - **API, `admin`:** `DELETE /v1/admin/title-aliases/:id` only, with its audit; error codes `ALIAS_SAME_AS_TITLE` in the shared list and the `errors` catalogue fr/en.
  - **Web:**
    - `components/seller/book-fields.tsx` (the field and suggestions), the « Mes livres » edit;
    - `components/catalog/book-card.tsx`, the live search row, the book page (line, link, admin removal);
    - messages `titleAlias.*` and the language names.
  - **SEO:** `components/json-ld.tsx`, `alternateName`.

## Decisions

- **Aliases hang on `Book`, not on a new `Work` table.** In binah a `Book` already is one language's printing of a work: editions carry no title, and an English translation with another title is another `Book`. Adding a `Work` level now would rewrite 04-01's model, the summaries and the search for no gain the owner asked for. `linkedBookId` gives the cross-language link. A `Work` level stays a later idea.
- **No `verified` flag; the source sets the weight** (owner, 13/12: the admin does not validate). An open link between two precise editions and a title-and-author match are trusted fully. A title typed by one seller only is published but weighs less (no fuzzy match, ranked after own titles), and leaves with that seller's listing. Two sellers agreeing lift it to full weight.
- **Weights in SQL**, in the match CTE, never in the app.
- **The admin only removes, after the fact, from the book page.** A tombstone keeps the removal: nothing recreates it.
- **The reader always sees `Book.title`**, the printed title. The alias only explains why the book matched.
- **Interface language**: read from the request's locale (12-01), passed to the search like the filters.
- **Split (owner, 13/12).** The Open Library and Wikidata lookup is story 15-05, right after this one. This story ships the seller field, the catalogue match, the search and the admin removal. The alias table already holds the open sources' `source` values and weight, so 15-05 needs no change to it.
- **Two sellers lift a typed title to full weight** (owner, 13/12).

## Test Plan

- Unit tests: the matcher (title and author, normalised); the weight of an alias by its source and claims.
- API e2e:
  - the seller field (published at once, 14-02 guard, same title, existing alias gets a claim, suggestions);
  - the auto-match on alias and on book creation, never on title alone;
  - the search (full and single-seller weights, both linked books, order by locale, typo, short word), suggest, the book page DTO;
  - withdrawal cleanup, admin removal (roles, audit, tombstone not recreated).
- Migration test: up, rollback, up.
- Web Vitest: the form field and suggestions, the card line in fr and en, the live search row, the book page line, link and admin removal, JSON-LD.
- Browser check (cdt, 390 and 1440 px).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | seller field published, guarded | |
| 2 | suggestions in the form | |
| 3 | auto-match on title and author | |
| 4 | linked books ranked by locale | |
| 5 | typo by weight, short word | |
| 6 | withdrawn with its listing | |
| 7 | admin removal, roles, tombstone | |
| 8 | live search | |
| 9 | book page line, JSON-LD | |
| 10 | browser check | |
