# Plan — Story 15-03

## Implementation Context

- Execution mode: `STANDARD` (migration, search ranking, an admin write route). TDD for the ranking tiers, the verified-only match and the admin routes' roles.
- Targets:
  - **Migration `book_title_alias`:**
    - table, enums, CHECKs, generated `searchTitle` and its GIN `gin_trgm_ops` index;
    - FK `linkedBookId` `ON DELETE SET NULL`;
    - rollback file and its test.
  - **API, `catalog`:**
    - `search.service.ts`: the match CTE and the rank (the second story to land after 15-01 merges `develop` first);
    - `suggest`;
    - the book page DTO;
    - `BookCardDto.matchedAlias`.
  - **API, `admin`:** a title-aliases module (controller, service, DTOs); audit through `audit`; error codes `ALIAS_SAME_AS_TITLE`, `ALIAS_EXISTS` in the shared list and the `errors` catalogue fr/en.
  - **Web:**
    - `components/catalog/book-card.tsx`, the live search row, the book page;
    - `app/[locale]/(admin)/admin/titles/`;
    - the admin navigation;
    - messages `titleAlias.*`, `admin.titles.*` and the language names.
  - **SEO:** `components/json-ld.tsx`, `alternateName`.

## Decisions

- **Aliases hang on `Book`, not on a new `Work` table.** In binah a `Book` already is one language's printing of a work: editions carry no title, and an English translation with another title is another `Book`. Adding a `Work` level now would rewrite 04-01's model, the summaries and the search for no gain the owner asked for. `linkedBookId` gives the cross-language link the owner wants. A `Work` level stays a later idea.
- **Verified only**: the match CTE filters `verified = true` in SQL, never in the app.
- **The reader always sees `Book.title`**, the printed title. The alias only explains why the book matched.
- **Interface language**: read from the request's locale (12-01), passed to the search like the filters.

## Test Plan

- API e2e:
  - the search (alias verified or not, both linked books, order by locale, typo, short word);
  - suggest;
  - the book page DTO;
  - the admin routes: roles, validation, audit, the symmetric link in one transaction.
- Migration test: up, rollback, up.
- Web Vitest: the card line in fr and en, the live search row, the book page line and link, the admin page (add, validate, remove), JSON-LD.
- Browser check (cdt, 390 and 1440 px).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | verified alias found, unverified not | |
| 2 | linked books ranked by locale | |
| 3 | typo and short word | |
| 4 | live search | |
| 5 | book page line, JSON-LD | |
| 6 | admin roles and audit | |
| 7 | validation errors | |
| 8 | browser check | |
