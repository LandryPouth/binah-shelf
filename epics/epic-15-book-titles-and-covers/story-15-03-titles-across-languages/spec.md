# Story 15-03 — Un titre trouvé dans l'autre langue

## User Value

A reader on the French site who types « Houseboy » finds « Une vie de boy ». The result shows its French title, with « Paru en anglais sous le titre *Houseboy* » under it. A reader on `/en` who types « Le Petit Prince » finds « The Little Prince » when an English copy is on sale, and the French book otherwise.

No title is ever translated by a machine. The links come from those who know the books, without the admin: an open source that ties two precise editions, the seller who lists the copy, or two catalogue books whose title and author match. The owner runs the platform alone and does no daily work here (owner, 13/12: « ce sont les vendeurs qui doivent faire tout ça, comme les titres, ou le système qui doit être assez intelligent pour le faire ou le faciliter »).

## Requirements

### Model

In binah a `Book` is a work **as printed in one language**: its editions have no title of their own, so a translation sold under another title is another `Book`.

- New table `BookTitleAlias`:
  - `bookId`;
  - `title`, the title as published, kept as typed;
  - `language` (ISO 639-1, CHECK as `Book_language_iso`);
  - `kind` ∈ `ORIGINAL`, `TRANSLATION`, `VARIANT`;
  - `source` ∈ `OPEN_LIBRARY`, `WIKIDATA`, `BNF`, `SELLER`, `CATALOGUE_MATCH`;
  - `sourceRef`, the source's id or URL, required for the three open sources;
  - `searchTitle`, generated `binah_normalise(title)`, with a GIN trigram index;
  - `removedAt`, `removedBy`: set when the admin removes it (see « Abuse »); a removed alias is a tombstone, never matched and never created again;
  - `createdAt`.
- New table `BookTitleAliasClaim (aliasId, listingId, sellerId, createdAt)`, unique on `(aliasId, listingId)`: who vouches for an alias typed by a seller.
- Unique on `(bookId, language, searchTitle)`.
- An alias equal to its book's own normalised title is refused, with 400 `ALIAS_SAME_AS_TITLE`.
- `linkedBookId`, nullable: the alias names another `Book` of the catalogue. A link is symmetric: both rows are written in one transaction.
- There is no `verified` flag. Every live alias (`removedAt` null) is published at once; its **source** sets how much it weighs in search (see « Search »).

### Where aliases come from, with no admin

1. **Open sources, automatically, when sure.**
   - When a `Book` gains an edition with a valid ISBN-13, a job looks the edition up:
     - Open Library: the edition by ISBN, its `works`, and the edition's `translation_of` / `translated_from`, or another edition of the same work in another language that has its own ISBN;
     - Wikidata: the edition by ISBN-13 (P212), its work (P629), and the work's other editions with a language (P407) and a title (P1476).
   - **Sure** means: the link ties **two precise editions**, each with a language and a published title (an edition entity or an ISBN on both sides). A work's label alone, a title with no edition behind it, or an edition with no language is not sure, and nothing is written.
   - A sure link is published without validation: source `OPEN_LIBRARY` or `WIKIDATA`, `sourceRef` the edition's id.
   - The job runs under the 14-04 lock, shares 15-01's Open Library budget (20 lookups a minute) and its `OPEN_LIBRARY_CONTACT` User-Agent; Wikidata at most 1 request a second with the same User-Agent. Without `OPEN_LIBRARY_CONTACT`, it does nothing.
   - An edition is looked up once; a `NONE` is looked up again after 30 days, like covers.
2. **The seller, in the listing form (04-07), optional.**
   - A field « Ce livre existe aussi en anglais sous le titre… » / « This book also exists in French as… ». The language is the other of fr/en; a book in another language gets a language choice.
   - Under the field, the system's suggestions, one tap to take: the open-source titles already found for this book, live aliases of the book, and catalogue books in that language by the same normalised author (`GET /v1/seller/books/:id/title-suggestions`, role seller).
   - What the seller types is published at once, like book sheets since 04-07: an alias with source `SELLER` and a claim for that listing. If the alias already exists, only the claim is added.
   - Checked at the boundary: title 1–200 characters, plain text, the 14-02 anti-contact guard (no phone number, no link, no address, no name); `ALIAS_SAME_AS_TITLE`; one alias per language per listing.
   - The seller sees and edits it in « Mes livres » like the rest of the copy.
3. **Catalogue matches, automatically.**
   - When an alias names a title in language L, and a catalogue `Book` in language L has the same normalised title **and** the same normalised author, the two books are linked both ways (`linkedBookId`), and the other book gets the reverse alias with source `CATALOGUE_MATCH`.
   - It runs when an alias is created and when a `Book` is created, in the same transaction. Never at read time.
   - Never on a title alone: two books with one title and two authors are never linked.

### Noise, kept low without an admin

- **Weight by source:**
  - `OPEN_LIBRARY`, `WIKIDATA`, `BNF`, `CATALOGUE_MATCH`, and a `SELLER` alias claimed by **two or more different sellers**: full weight, every tier of the search, typos included;
  - a `SELLER` alias claimed by **one seller only**: matches by exact, prefix or inside only (no `word_similarity`), and at equal tier ranks after a book whose own title matches and after a full-weight alias.
- **Withdrawn with its listing:** when a listing is withdrawn or deleted (not when sold out), its claims go. A `SELLER` alias left with no claim is deleted in the same transaction, unless another source holds the same title (then it keeps that source).
- **Rate:** an alias is written only through a listing the seller owns; the 14-03 per-account limits apply to the listing write that carries it.

### Abuse, after the fact only

- No validation queue, no `/admin/titles` page, nothing to do day to day.
- On a book page, seen as admin, each alias line has « Retirer ce titre »: `DELETE /v1/admin/title-aliases/:id`, `@Roles('ADMIN')`. It sets `removedAt` / `removedBy` and writes an `AuditEntry`; the reverse link of a linked book is removed in the same transaction.
- A removed alias is never matched and never created again, by the job, a seller or a match: a seller's listing still saves, and the alias is not published.

### Search (06-01 search, no-word search excluded, 06-05 live search)

- **Which books match:**
  - a book matches by its own `searchText`, as today;
  - **or** by a live alias whose `searchTitle` matches the query, using the same tiers as `searchTitle` at `search.service.ts:129-143` (exact, prefix or inside, then `word_similarity`), within the limits of its weight above;
  - removed aliases never match.
- **Rank:**
  - an alias match takes the tier of the matched alias, lowered as above for a single-seller alias;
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

- Under the title, the book's live aliases in other languages: « Paru en anglais sous le titre *Houseboy* ».
- A linked book on sale has a link to its page.
- The JSON-LD `Book` of 14-06 gains `alternateName` (full-weight aliases only), and `workTranslation` / `translationOfWork` when linked.

## Acceptance Criteria

- [ ] Given « Une vie de boy » (fr) whose edition's ISBN, in the fake Open Library, is `translation_of`-linked to an edition « Houseboy » (en) with its own ISBN, when the job runs, then the alias « Houseboy » (en, `OPEN_LIBRARY`, `sourceRef`) is published with no validation, and « houseboy » on `/fr` finds the book with « Paru en anglais sous le titre *Houseboy* »; given the fake has only a work label with no edition in English, then nothing is written; given `OPEN_LIBRARY_CONTACT` unset, then no request leaves.
- [ ] Given a seller lists « Le Petit Prince » and types « The Little Prince » in the field, then the alias is published at once and « little prince » on `/en` finds the book; given a phone number or a link in the field, then 400 with the 14-02 code's sentence in the seller's language; given the book's own title, then 400 `ALIAS_SAME_AS_TITLE`.
- [ ] Given the open source found « Houseboy » for a book, when its seller opens the form, then « Houseboy » is offered as a suggestion and one tap fills the field.
- [ ] Given « Une vie de boy » (fr) and « Houseboy » (en), both by Ferdinand Oyono, when the alias « Houseboy » is created, then the two books are linked both ways; given a « Houseboy » by another author, then they are not linked.
- [ ] Given both linked books on sale, when a reader searches « houseboy » on `/fr`, then both are found and « Une vie de boy » comes first; on `/en`, « Houseboy » comes first and carries no « Published in… » line.
- [ ] Given the typo « housebuy », then a full-weight alias matches through `word_similarity`, and an alias typed by one seller only does not; given « boy », then an alias match does not outrank a book whose own title matches better.
- [ ] Given an alias typed by one seller only, when that seller withdraws the listing, then the alias is gone and the search no longer finds the book by it; given a second seller had claimed it, then it stays.
- [ ] Given the admin removes an alias from the book page, then it no longer matches, an audit row records who, what and the before/after state, and neither the job nor a seller typing it again creates it again; given a reader or a seller calling that route, then 403; signed out, 401.
- [ ] Given the live search on `/fr` typing « Little Pri », when « Le Petit Prince » has the alias « The Little Prince », then it appears with « *The Little Prince* (anglais) ».
- [ ] Given the book page of « Une vie de boy », then it lists « Paru en anglais sous le titre *Houseboy* » with a link to « Houseboy »'s page when on sale, and its JSON-LD has `alternateName`.
- [ ] Browser check at 390 px and 1440 px: the form field with a suggestion, a cross-language search on `/fr` and `/en`, the book page line, the admin's « Retirer ce titre ».

## Edge Cases

- Two English titles for one work (« The Stranger » US, « The Outsider » UK): two aliases, kind `TRANSLATION` and `VARIANT`, both searchable.
- An alias shared by two different books (« The Little Prince » for the novel and for a guidebook): each book has its own row. Ranking breaks the tie by author match and stock, as today. Two books are never merged.
- Two sellers typing two different English titles for one book: two aliases, each weighed by its own claims.
- A linked book deleted: `linkedBookId` is set to null and the alias stays.
- The open source and a seller give the same title: one row, full weight from the source; the seller's claim is kept so the withdrawal does not delete it.

## UX

- Boards: `Vendeur-ajout*` (the field and its suggestions, under the book's title), `Recherche*`, `Recherche-resultats-mobile`, the book page.
- The line under the title uses the existing secondary text style.
- Copy fr/en via messages (12-07's checks apply):
  - « Ce livre existe aussi en anglais sous le titre… » / « This book also exists in English as… » (and the French counterpart);
  - « Suggestions » / « Suggestions »;
  - « Retirer ce titre » / « Remove this title ».

## Out of Scope

- An admin page or a validation queue for titles (owner, 13/12).
- Machine translation of a title.
- `wikidataQid` on `Book`.
- Merging books into works.
- The seeded pairs (15-04, last of all epics).
