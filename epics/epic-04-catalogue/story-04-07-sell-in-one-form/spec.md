# Story 04-07 — Vendre un livre en un seul formulaire

## User Value

A bookshop owner who is not technical puts a book on sale in under a minute: they type the title, tap the book when Binah already knows it (every field fills itself, all still editable), or type it themselves when it does not. They add a price, a condition and one photo, then publish. The copy is online at once. Nobody checks it first (*décidé par le propriétaire le 05/12/2026*: no review of book sheets).

**Must land first:** story 04-06 (« Mes livres » and its edit view), on `develop`.

## Requirements

- **Boards first.** Rewrite boards `Vendeur-ajout` and `Vendeur-ajout-mobile` to this form (repo file, then the same file sent to the online canvas, per `docs/design/README.md`). Show them to the owner in Chrome (`cdt`) before coding the web. Drop section 01 « Quel livre ? » and the « Pas dans le catalogue ? » block.
- `/seller/books/new` « Ajouter un livre », in one column of sections:
  - **01 « Le livre »**: « Titre » (required). From 2 characters, after a pause in typing, up to 10 suggestions of books Binah already knows (`GET /v1/seller/editions?q=`, the 04-02 search): title, author, « publisher · year ». One tap fills title, author, publisher, year, ISBN, language, genre and pages. Every field stays editable. « Effacer » empties the section. No suggestion, or none tapped: the shop types the fields. « Auteur » (required). Then, folded under « Plus de détails (facultatif) » and opened by itself when a suggestion filled one of them: « Éditeur », « Année », « ISBN », « Langue », « Genre » (the rayons), « Nombre de pages ».
  - **02 « Votre exemplaire »**: « Prix » (required, 100–500 000 F whole), « État » (required, the five conditions), « Quantité » (optional, 1 by default, 1–99), « Votre description » (optional, ≤ 500 characters, for every condition; it replaces « Défauts à signaler »), « Votre référence » (optional, unchanged).
  - **03 « Photos »**: 04-03's section. **At least one photo to publish, whatever the condition** (`PHOTO_OPTIONAL_FOR` goes); up to 6.
  - **04 « Remise »**: « à venir », unchanged.
  - « Publier sur ma vitrine » → `PUBLISHED`, public at once. « Garder en brouillon » stays (see Assumption A2).
- **API** — `POST /v1/seller/listings` takes `book: { title, author, publisher?, publishedYear?, isbn?, language?, rayon?, pages? }`, an optional `fromEditionId` (the suggestion tapped), and the copy fields. In one transaction it finds or creates the work and the edition, then the copy. `editionId` is no longer accepted. Which book the copy joins:
  1. a valid ISBN (ISBN-10 or 13 checksum, normalised to 13) that Binah knows → that edition and its work. If the title or author typed differs from that work after `binah_normalise`, the API answers 409 `ISBN_OTHER_BOOK` with that book and writes nothing. The form says « Cet ISBN est celui de « <titre> » de <auteur> » and offers « C'est ce livre », which fills the fields;
  2. `fromEditionId` given, and title, author, publisher, year, ISBN and pages as that edition has them → that edition;
  3. otherwise the oldest work with the same normalised title and the same normalised author, or a new work. Inside it, an edition with the same ISBN, or the same normalised publisher, year and pages (an empty field equals an empty field), or a new edition.
  Every work and edition a shop creates is public with its first published copy: no pending state (`status` written `APPROVED`; story 04-08 removes the column). `proposedByStoreId` records the creating shop and is never shown.
- **A shop never overwrites a shared book.** Joining an existing work or edition, a value the shop typed only fills a field that is empty there (language, genre, publisher, year, pages). It never replaces a value. The copy's own fields (price, condition, description, photos) are the shop's alone.
- **Edit** (`/seller/books/[id]`, `PATCH /v1/seller/listings/{id}`): section 01 shows the same « Le livre » fields, for every status (Assumption A3). A change runs the same rules and may move the copy to another work or edition. A work or edition left with no copy at all is deleted in the same transaction. The copy keeps its id, so a reader's shelf keeps it.
- **Optional genre and language** (migration): `Book.rayon` and `Book.language` become nullable, with no default. The `Book_language_iso` CHECK holds when the value is set. Readers: a book without genre or language shows no tag and no « Du même rayon » rail, is counted under no value of that facet, and is left out by that filter.
- **Price hint** (04-06) reads the copies of the same **work** and condition, every edition counted. Free-typed editions would otherwise leave each edition alone. The 3-other-shops floor stays.
- **Removed from the seller side:** the proposal flow of 04-04: `EditionProposal`, `POST /v1/seller/editions`, `PATCH /v1/seller/editions/{id}`, the similar-references check and the `proposalLimit`. References already pending stay as they are until story 04-08.
- **MVP gate** (*précisé par le propriétaire le 05/12/2026*): an approved shop (epic 03) publishes. No plan, subscription or other gate anywhere in this form.

## Acceptance Criteria

- [ ] Given an approved shop on `/seller/books/new`, when it types « Ville cr », then at most 10 suggestions show (title, author, publisher · year), and tapping one fills title, author, publisher, year, ISBN, language, genre and pages, each still editable.
- [ ] Given a tapped suggestion left unchanged, 2 500 F, « Bon état » and one photo, when « Publier sur ma vitrine » is sent, then the copy is on that edition, in `/search` and on the book page at once, and « Mes livres » shows it « En ligne ».
- [ ] Given a title and author no book has and no optional field, when published, then one work and one edition are created, the copy is public at once, and its book page shows no publisher, year, pages, language or genre row or tag.
- [ ] Given « ville  cruelle » / « mongo beti » typed without tapping a suggestion, while the work « Ville cruelle » by « Mongo Beti » exists, when published, then the copy joins that work, and no second work is created.
- [ ] Given a missing title, author, price or condition, when sent, then 400 names the field and nothing is written. Given no photo, when published, then 400 `PHOTO_REQUIRED` for every condition, « Neuf » included.
- [ ] Given a known ISBN with another book's title, when sent, then 409 `ISBN_OTHER_BOOK` carries that book and nothing is written, and the form offers « C'est ce livre ».
- [ ] Given a work in « fr » with an empty genre, when another shop publishes a copy of it with « en » and « Essais », then the work stays « fr » and its genre becomes « Essais ».
- [ ] Given a published copy alone on its work, when its shop corrects the author in the edit view, then the copy moves to the matching or a new work, the emptied work and edition are deleted, readers see the change at once, and a reader's shelf still holds the copy.
- [ ] Given no quantity, when published, then quantity is 1. Given 0 or 100, then 400.
- [ ] Given a reader, the seller of a pending shop, or no session, when they post a listing, then 403, 403, 401.
- [ ] Given the migration applied, when a book has no genre or language, then the search facets count it under no rayon or language and its page shows no tag. Given the rollback script, then every null becomes `ROMANS` / `fr` and the columns are NOT NULL again.
- [ ] Given the form at 390 px and 1440 px, when it is filled and published, then it follows the rewritten boards Vendeur-ajout and Vendeur-ajout-mobile.

## Edge Cases

- Two shops create the same new book at the same moment → two works (two cards). This is accepted (*décidé par le propriétaire le 05/12*: a rare duplicate is two cards). There is no lock across shops.
- A suggestion tapped, then the title edited → rule 3, not rule 2: the copy may join another work or create one.
- An ISBN with a bad checksum → 400 on `isbn`, as in 04-04.
- Title or author with only spaces or control characters → 400 (`ListingText`). Title ≤ 200, author ≤ 120 (04-04's bounds).
- Slug of a new work: 04-04's slug writer (unique suffix), never a client value.
- An edit that leaves an edition with copies of other shops → nothing is deleted.
- An existing published « Neuf » copy without a photo stays online (the rule is not retroactive). Republishing it after a withdrawal needs a photo.

## UX

Boards `Vendeur-ajout`, `Vendeur-ajout-mobile` (rewritten by this story) and `Vendeur-stock*` for the edit view's place. Copy in `fr.json` under `listingForm` (the `editionProposal` keys go). Suggestions are a listbox under the title field (keyboard: arrows, Enter; on mobile, rows ≥ 44 px). The optional block is a disclosure, not a drawer.

## Assumptions

- Assumption (unconfirmed): A1 — a copy joins an existing book only by a known ISBN, an unchanged tapped suggestion, or the same title **and** author after normalisation (accents, case, spaces). Any other edit of the title or author makes a separate book, so a separate card. Question: is this the matching the owner wants? Recommended: yes. It never merges two different books, and a duplicate is accepted.
- Assumption (unconfirmed): A2 — « Garder en brouillon » stays next to « Publier sur ma vitrine ». A draft needs no photo and is never public. Question: keep drafts, or keep only « Publier »? Recommended: keep them. They already exist (04-02, 04-06) and are not a review state.
- Assumption (unconfirmed): A3 — the book fields of a copy stay editable after it is published, and a change can move the copy to another book (04-06 had locked the book once published). Question: may a shop change the book of a published copy? Recommended: yes. The owner said « everything stays editable », and shops correct typos. The copy keeps its id and its readers' shelves.

## Out of Scope

- Removing the desk, the pending and refused states and their data (04-08).
- Search and book page changes (04-09, 04-10).
- Scanning a barcode (Phase 2). Stock changes after creation (epic 05).
- A shop editing the shared fields of a book other shops sell (never; it fills blanks only).
