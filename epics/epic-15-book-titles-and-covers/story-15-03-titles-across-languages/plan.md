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
- **Implementation decisions (run of 13/12):**
  - **A claim names the shop** (`BookTitleAliasClaim.storeId`), not the account: a seller is their shop, and « two different sellers » counts distinct shops.
  - **A linked seller title becomes `CATALOGUE_MATCH`.** Assumption (owner absent): once a title and an author match a catalogue book, the title is no longer one shop's word. It gets full weight and stays when that shop withdraws its copy. Its claims stay recorded.
  - **The admin's removal tombstones the reverse title too.** The link is symmetric, so removing « Houseboy » on « Une vie de boy » also removes « Une vie de boy » on « Houseboy », in the same transaction and audit line (`after.reverseAliasRemoved`). A seller who types either one again saves the copy, and the title stays removed.
  - **Relevance is one integer from 0 to 15**, read by the cursor: `tier × 4 + 2 (weak title best) + 1 (book not in the page's language)`. The tiers are 0 (exact), 1 (inside the title), 2 (author) and 3 (typo or other words). The cursor's rank range grew from 0–3 to 0–15. `searchScope` includes the page language, so a `/fr` cursor never continues `/en`. Without `lang` (the API called as before), the language bit is 0 and existing orders do not change. The sellers' edition search (`rank()`, `matches()`) is unchanged.
  - **A weak title matches only as typed** (`searchTitle LIKE %query%`). A full-weight title also matches word by word with one edit, like the book's own text. `word_similarity` is computed against the alias's title when the alias found the book.
  - **`matchedAlias` is set only when the alias matched strictly better** than the book's own text, and is in another language than the book. At an equal tier, the book's own title wins and the card shows no line.
  - **Suggestions are asked by edition** (`GET /v1/seller/editions/:id/title-suggestions`), not by book. The form knows the edition a suggestion filled, or the copy's edition in « Mes livres ». A new book that is not in the catalogue yet gets no suggestion.
  - **Re-publishing a withdrawn copy does not bring its title back.** The withdrawal released the claim. The seller types the title again in « Mes livres ».
  - **Language names:** `titleAlias.languages` for fr and en. Any other code falls back to `Intl`'s name rather than the bare code, lower-cased inside a French sentence (« Paru en allemand »). Assumption (owner absent): the spec allowed the code as fallback, and a name reads better.
  - **JSON-LD:** `alternateName` lists full-weight titles only, and `workTranslation` lists linked books on sale. `translationOfWork` is not written: nothing says which book is the original until 15-05 brings a source for it. Assumption (owner absent).
  - **The admin's removal route lives in `listings/`** (`title-alias-removal.controller.ts`), still `DELETE /v1/admin/title-aliases/:id` with `@Roles('ADMIN')`. `admin/` may not read the catalogue (`admin-no-catalog-listings`, 04-08), and `catalog/` may not read identity (`catalog-no-shelf-no-identity`). `listings` may use both through their public faces, and already holds the sellers' title suggestions.
  - **Risk recorded:** a title typed on a draft copy is live at once, as the spec says every typed title is; it leaves with the copy only when that copy is withdrawn or deleted.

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
| 1 | seller field published, guarded | `apps/api/test/title-aliases.e2e-spec.ts::1. a seller types the other title: published at once, found on /en; a phone or the own title refused` |
| 2 | suggestions in the form | `apps/api/test/title-aliases.e2e-spec.ts::2. the form offers the book's live titles and catalogue books by the same author` |
| 3 | auto-match on title and author | `apps/api/test/title-aliases.e2e-spec.ts::3. a title and an author that match link two books both ways, never a title alone` |
| 4 | linked books ranked by locale | `apps/api/test/title-aliases.e2e-spec.ts::3. a title and an author that match link two books both ways, never a title alone` |
| 5 | typo by weight, short word | `apps/api/test/title-aliases.e2e-spec.ts::5. a typo finds a full-weight title only; a short word never outranks a better own title` |
| 6 | withdrawn with its listing | `apps/api/test/title-aliases.e2e-spec.ts::6. a withdrawn copy takes its lone title with it; a second shop's claim keeps it` |
| 7 | admin removal, roles, tombstone | `apps/api/test/title-aliases.e2e-spec.ts::7. the admin removes a title: no longer matched, journaled, never written again; only the admin` |
| 8 | live search | `apps/api/test/title-aliases.e2e-spec.ts::8. the live search shows the title it matched` |
| 9 | book page line, JSON-LD | `apps/web/__tests__/book-page.test.tsx::lists each title in the reader's words, a link to the linked book on sale, nothing to remove for a reader` |
| 10 | browser check | browser check of 13/12 on `binah6_test` (cdt, 390 and 1440 px), noted in `tasks.md` `## Result` |
