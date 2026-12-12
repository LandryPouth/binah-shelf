# Story 15-03 — Un titre trouvé dans l'autre langue

## User Value

A reader on the French site who types « Houseboy » finds « Une vie de boy ». The result shows its French title, with « Paru en anglais sous le titre *Houseboy* » under it. A reader on `/en` who types « Le Petit Prince » finds « The Little Prince » when an English copy is on sale, and the French book otherwise. No title is ever translated by a machine: every link between two titles has been checked by a person.

## Requirements

### Model

In binah a `Book` is a work **as printed in one language**: its editions have no title of their own, so a translation sold under another title is another `Book`.

- New table `BookTitleAlias`:
  - `bookId`;
  - `title`, the title as published, kept as typed;
  - `language` (ISO 639-1, CHECK as `Book_language_iso`);
  - `kind` ∈ `ORIGINAL`, `TRANSLATION`, `VARIANT`;
  - `source` ∈ `ADMIN`, `OPEN_LIBRARY`, `WIKIDATA`, `BNF`;
  - `sourceRef`, the source's id or URL, required unless the source is `ADMIN`;
  - `verified`, a boolean, false by default;
  - `verifiedBy`, `verifiedAt`;
  - `searchTitle`, generated `binah_normalise(title)`, with a GIN trigram index;
  - `createdAt`.
- Unique on `(bookId, language, searchTitle)`.
- An alias equal to its book's own normalised title is refused, with 400 `ALIAS_SAME_AS_TITLE`.
- An alias may name another `Book` of the catalogue: `linkedBookId`, nullable. This is how « Une vie de boy » and « Houseboy » point at each other when both are on sale. A link is symmetric: the admin action writes both rows in one transaction.

### Search (06-01 search, no-word search excluded, 06-05 live search)

- **Which books match:**
  - a book matches by its own `searchText`, as today;
  - **or** by a **verified** alias whose `searchTitle` matches the query, using the same tiers as `searchTitle` at `search.service.ts:129-143`: exact, prefix or inside, then `word_similarity`;
  - unverified aliases never match.
- **Rank:**
  - an alias match takes the tier of the matched alias;
  - at equal tier, a book in the interface's language comes first;
  - then the existing order.
  - Linked books: when « Houseboy » matches and both books are on sale, the one in the interface's language comes first, and the other follows.
- **What the card shows:**
  - always the book's own `title`, never the alias's;
  - matched through an alias of another language, a line under the title: « Paru en anglais sous le titre *Houseboy* » / « Published in French as *Une vie de boy* ».
  - The language name is written in the reader's language, from the messages, for fr, en and the other ISO codes the catalogue holds (fallback: the code).
  - `BookCardDto` gains `matchedAlias: { title, language } | null`.
- **Live search:** the same match, with the same line, shortened to « *Houseboy* (anglais) » / « *Houseboy* (English) ».

### Book page

- Under the title, the book's verified aliases in other languages: « Paru en anglais sous le titre *Houseboy* ».
- A linked book on sale has a link to its page.
- The JSON-LD `Book` of 14-06 gains `alternateName` (the verified aliases), and `workTranslation` / `translationOfWork` when linked.

### Admin

- A page `/admin/titles`, role admin, in the admin navigation, fr/en.
- It shows:
  - the suggested aliases, `verified = false` (15-04 fills them), each with its source as a link, its book, and the other book if linked;
  - the verified ones.
- Actions:
  - **« Valider »** sets `verified`, `verifiedBy` and `verifiedAt`, and writes an `AuditEntry`;
  - **« Retirer »** deletes the row, with an audit;
  - **« Ajouter un titre »** for a book: title, language, kind and an optional linked book (search by title). It creates the alias already verified, with source `ADMIN` and an audit.
- API: `GET/POST/DELETE /v1/admin/title-aliases`, `POST /v1/admin/title-aliases/:id/verify`, all `@Roles('ADMIN')`, validated at the boundary (title 1–200 characters, plain text with the 14-02 checks, language ISO).

## Acceptance Criteria

- [ ] Given « Une vie de boy » (fr) with a verified alias « Houseboy » (en), when a reader searches « houseboy » on `/fr`, then the book is in the results with its French title and « Paru en anglais sous le titre *Houseboy* »; given the alias not verified, then it is not found.
- [ ] Given « Une vie de boy » (fr) and « Houseboy » (en), both on sale and linked, when a reader searches « houseboy » on `/fr`, then both are found and « Une vie de boy » comes first; on `/en`, « Houseboy » comes first and carries no « Published in… » line (it matched its own title).
- [ ] Given a typo « housebuy », when searched, then the alias matches through `word_similarity` as a title does today; given « boy », then the alias match does not outrank a book whose own title matches better.
- [ ] Given the live search on `/fr` typing « Little Pri », when « Le Petit Prince » has the verified alias « The Little Prince », then it appears with « *The Little Prince* (anglais) ».
- [ ] Given the book page of « Une vie de boy », then it lists « Paru en anglais sous le titre *Houseboy* » with a link to « Houseboy »'s page when on sale, and its JSON-LD has `alternateName`.
- [ ] Given a reader or a seller, when they call any `/v1/admin/title-aliases` route, then 403; signed out, 401. Given the admin adds, validates or removes an alias, then an audit row records who, what and the before/after state.
- [ ] Given an alias equal to the book's title, or a title with a phone number, then 400 with the code's sentence in the admin's language.
- [ ] Browser check at 390 px and 1440 px: a cross-language search on `/fr` and `/en`, the book page line, `/admin/titles` (add, validate, remove).

## Edge Cases

- Two English titles for one work (« The Stranger » US, « The Outsider » UK): two aliases, kind `TRANSLATION` and `VARIANT`, both verified, both searchable.
- An alias shared by two different books (« The Little Prince » for the novel and for a guidebook): each book has its own row. Ranking breaks the tie by author match and stock, as today. Two books are never merged.
- A linked book deleted: `linkedBookId` is set to null and the alias stays.

## UX

- Boards: `Recherche*`, `Recherche-resultats-mobile`, the book page.
- The line under the title uses the existing secondary text style.
- The admin page follows `/admin/translation` (12-05). Copy fr/en via messages (12-07's checks apply).

## Out of Scope

- Suggestions while a seller lists a book.
- Seller-entered aliases.
- Automatic import (15-04 brings the seeded pairs).
- `wikidataQid` on `Book`.
- Merging books into works.
