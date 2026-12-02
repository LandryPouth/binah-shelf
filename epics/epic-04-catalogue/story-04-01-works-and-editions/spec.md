# Story 04-01 — Une œuvre et ses éditions

## User Value

A seller will sell a precise edition (this ISBN, this publisher, this format), while a reader still looks for a book. Today `Book` is both: one row per title carrying one ISBN and one publisher. This story splits it — the work keeps its page, each edition its own row — before anything writes listings, so later stories attach copies to the right edition. Readers see nothing break; the book page names the copy's edition.

## Requirements

- `Book` becomes the **work**: `slug`, `title`, `author`, `rayon`, `language`, `summary`, timestamps. `/books/[slug]` keeps its address.
- New `BookEdition`: `id`, `bookId` (its work), `isbn` (nullable, unique, ISBN-13 digits), `publisher`, `publishedYear`, `format`, `pages`, timestamps; the CHECK constraints of these columns move with them. No cover image (pictures belong to a listing, rule P4, brief §5.5).
- `Listing` gains `editionId` (required). `Listing.bookId` stays and must name the edition's work: a composite foreign key `(editionId, bookId)` → `BookEdition(id, bookId)`, so the catalogue seam's joins on `bookId` keep working and can never disagree.
- Migration with backfill, in one transaction: one edition per existing `Book` carrying its ISBN, publisher, year, format, pages; every listing points at it; then the columns leave `Book`.
- Search keeps finding by title, author, publisher and ISBN digits, accent- and case-free (06-01, 06-05): the work's search text includes its editions' publishers and ISBN digits (approach in `plan.md`).
- Book page (`GET /v1/books/{slug}?listing=`): the copy shown is still one shop's copy (P5). Its reference block reads **the copy's edition** (ISBN, publisher, year, format, pages). When the work has more than one edition, the copy is labelled with its edition (« Présence Africaine · poche · 1971 ») in the page and in the « D'autres boutiques l'ont » list; the last-copy and sold-out rules of 06-03 count copies of **the work** (any edition), each listed copy naming its edition. *Décidé par l'humain le 02/12: the book page is the work; its editions appear only as the label of each copy.*
- Seed: every seed book gets one edition; one seed work gets two editions (two publishers) with copies in two shops, so the label is visible in development.
- OpenAPI regenerated; field names of the book page response unchanged where they still mean the same thing.

## Acceptance Criteria

- [ ] Given the database before the migration with N books and M listings, when the migration runs, then there are N editions each carrying its book's former ISBN, publisher, year, format and pages, every listing's `editionId` names its book's edition, and `Book` no longer has those columns.
- [ ] Given a listing whose `editionId` belongs to another work than its `bookId`, when it is written, then the database refuses it.
- [ ] Given two editions with the same ISBN, when the second is written, then the database refuses it.
- [ ] Given the epic 06 suites (search, filters, home, book page, live search, shelf, stores), when they run after the migration, then they pass with only the fixtures' shape changed, never an expectation weakened.
- [ ] Given a copy of an edition published by « Présence Africaine » with a 13-digit ISBN, when a reader searches « presence africaine » or the 13 digits, then that copy is in the results.
- [ ] Given a work with two editions, each with a copy in a different shop, when the book page of one copy is opened at 390 px and 1440 px, then the reference block shows that copy's edition and the copy is labelled with its edition; given a work with one edition, then no edition label appears.
- [ ] Given the last copy of a work in one shop and a copy of another edition in a second shop, when the book page is opened, then « Si celui-ci part, 1 autre boutique l'a » appears (counting the work, every edition).
- [ ] Given the search performance test of 06-02 on its generated catalogue, when it runs after the migration, then its p95 stays within the budget the test already asserts.

## Edge Cases

- A book with no ISBN, publisher or year: its edition has nulls; the page hides the empty rows (06-03 behaviour).
- An edition's publisher changes: the work's search text follows (trigger), in the same transaction.
- `ShelfItem` rows survive the migration (they point at listings, which keep their ids).

## UX

Boards Livre, Livre-mobile, Livre-exemplaire-mobile: only the edition label is new, in the copy's line and the other-shops list, with existing tokens and type.

## Out of Scope

Creating or editing editions (04-04, 04-05); a list of editions on the book page; the seller side (04-02).
