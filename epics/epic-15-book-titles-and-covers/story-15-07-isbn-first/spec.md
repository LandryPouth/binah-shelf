# Story 15-07 — L'ISBN d'abord

## User Value

A seller lists « Can't Hurt Me » at the stall: they type, or read off the back of the book, its ISBN, and the book's own facts appear by themselves (title, author, publisher, year, pages, language and the cover). They only write what belongs to their copy: its condition, its price, its description and its photos. They cannot misspell the title or change the year of a book whose facts come from the catalogue or an open source, so every shop's copy of that edition shows the same sheet. When the facts are wrong, they tap « Signaler une erreur » and the owner fixes them once, for everyone. A book with no ISBN, or an ISBN nobody knows (common for local Cameroonian editions), is typed by hand as today. *(owner, 13/12/2026)*

## What exists today (repo-observed)

- Story 15-06's studio, step 1 « Le livre » (`components/seller/studio/*`, fields from `components/seller/book-fields.tsx`): title, author, then « Plus de détails » (publisher, year, ISBN, language, rayon, pages). The ISBN is optional and sits in the hidden part.
- Suggestions while typing the title: `GET /v1/seller/editions?q=` (catalogue editions only); tapping one fills the fields (`fromEditionId`).
- `catalog/book-resolution.ts`, rule 1: a valid ISBN Binah already knows joins that edition; a title or author that differs (after `binah_normalise`) is 409 `ISBN_OTHER_BOOK`; any other field of a shared row is only filled when empty, never replaced (`fillBlanks`).
- Story 15-01: `GET /v1/seller/editions/cover?isbn=` looks the cover up at Open Library within 8 s, stores it by ISBN (`EditionCover`) and copies it to Cloudinary.
- Story 15-05: `common/open-library/` holds the process's Open Library budget (15 lookups a minute, shared) and the identity (`BinahShelf/<version> (+<OPEN_LIBRARY_CONTACT>)`); `catalog/title-links/open-library-title-links.ts` reads `/isbn/{isbn13}.json` (redirect to `/books/OL…M.json`, same host only), and `sure-links.ts` has `publishedTitle` and `openLibraryLanguage` (MARC → ISO 639-1).
- No book facts are read from any source today; `BookEdition` keeps no provenance for its facts.

## Requirements

### The ISBN first

- In step 1 « Le livre », the **ISBN is the first field** (first in reading and tab order, at 390 and 1440 px), with the hint « Au dos du livre, au-dessus du code-barres » and a link « Pas d'ISBN ? » that moves the focus to the title (manual entry).
- The other book fields stay on the page below it, so a seller with no ISBN types them as today.
- ISBN-10 and ISBN-13 are accepted, with separators; an invalid one shows today's `ISBN_INVALID` sentence under the field and looks nothing up.

### The lookup

- `GET /v1/seller/editions/by-isbn?isbn=<typed>` (role seller, own shop as 15-01's cover route), called by the studio when a valid ISBN is complete (and again on « Réessayer »). It answers:
  - `isbn13`;
  - `status`: `CATALOGUE` (an edition Binah knows), `FOUND` (Open Library, or corrected by the owner), `NONE` (nobody knows it), `UNKNOWN` (could not ask now: budget, timeout, error);
  - `source`: `CATALOGUE`, `OPEN_LIBRARY`, `ADMIN` or null;
  - `edition`: the catalogue edition (`SellerEditionDto`) when `CATALOGUE`;
  - `facts`: `{ title, author, publisher, publishedYear, pages, language }`, each field possibly null;
  - `locked`: the names of the facts that have a value (the ones the studio shows read-only);
  - `cover`: 15-01's answer for that ISBN (same shape as `/editions/cover`).
- Order: **the catalogue first** (`BookEdition.isbn`), then the stored facts (`IsbnFacts`), then Open Library. No source other than Open Library in this story.
- Open Library, through 15-05's `common/open-library` budget and identity, fixed host `openlibrary.org`, only a valid ISBN-13 sent:
  - `/isbn/{isbn13}.json` (redirect followed only to `/books/OL…M` on the same host): `title` (`publishedTitle`), `publishers[0]`, `publish_date` (the first year 1450 … next year), `number_of_pages`, `languages` (`openLibraryLanguage`), `authors[].key`;
  - then `/authors/OL…A.json` for at most 3 authors (`name`), joined with « , »;
  - each request takes one lookup from the shared budget; the whole lookup has 8 s; past the budget or the time, `UNKNOWN`, nothing stored.
  - **FOUND needs a title and an author**; otherwise `NONE`.
- Stored once by ISBN in `IsbnFacts` (FOUND or NONE, with `sourceId` = the `/books/OL…M` key and `checkedAt`): FOUND is never asked again; NONE is asked again after 30 days (15-01's rule); `UNKNOWN` is never stored.
- The title is kept **exactly as the source gives it**, in the edition's language: never translated, never re-cased (owner rule, decision 1).
- Without `OPEN_LIBRARY_CONTACT`, Open Library is never asked (`UNKNOWN`), as in 15-01.

### What the studio shows

- While looking up: the book fields show a skeleton under the ISBN (never an empty box).
- `CATALOGUE` / `FOUND`: the facts fill the fields; each fact with a value is **read-only** with a lock icon and the line « D'après le catalogue Binah » / « D'après Open Library » / « D'après Binah » (`ADMIN`). A fact the source did not give stays editable. 15-01's cover box shows the cover. A link « Signaler une erreur » sits under the facts.
- `NONE`: « Nous ne connaissons pas cet ISBN : remplissez la fiche. » and every field editable.
- `UNKNOWN`: « Recherche impossible pour l'instant. » with « Réessayer », every field editable (the seller is never blocked).
- Changing the ISBN after facts were filled: an `AlertOverlay` asks « Changer d'ISBN efface la fiche remplie » (Changer / Annuler); on « Changer », the locked facts are cleared and the new ISBN is looked up.
- Erasing the ISBN unlocks the fields (they keep their values, now editable).
- The draft (15-06) saves the facts filled like any typed value; it also keeps `isbnLookup` (`status`, `source`) so a draft reopened on another device shows the same locks without asking again.

### The lock, held by the server

- Publishing (15-06's `POST /v1/seller/drafts/:id/publish`, and the create and update routes it reuses: `POST /v1/seller/listings`, `PATCH /v1/seller/listings/:id`) with a valid ISBN:
  - a catalogue edition: today's rule 1, unchanged (title or author that differs → 409 `ISBN_OTHER_BOOK`; other fields only fill blanks);
  - no catalogue edition but `IsbnFacts` FOUND: the facts with a value **replace** what the body says for publisher, year, pages and language; a title or author that differs (after `binah_normalise`) → 409 `ISBN_OTHER_BOOK` naming the source's title and author (`edition` null, `facts` given). A fact the source did not give is taken from the body.
  - no `IsbnFacts` row yet (a client that skipped the lookup): the publish path asks the lookup first (outside the transaction, same 8 s and budget), then applies the rule above; `UNKNOWN` or `NONE`: the body is used as typed.
- A new edition made from source facts keeps its provenance: `BookEdition.factsSource` (`SELLER`, `OPEN_LIBRARY`, `ADMIN`) and `factsSourceId` (`/books/OL…M`). Every edition existing before this story is `SELLER`.
- The work is still found or made by today's rule 3 (same normalised title and author), so two sellers of one ISBN always land on one edition and one work.

### « Signaler une erreur »

- Shown when facts are locked (catalogue or source). Opens an `Overlay`: « Qu'est-ce qui est faux ? » with a `Checkbox` per fact shown (at least one), an optional note (at most 300 characters, 14-02's contact guard), « Envoyer ».
- `POST /v1/seller/isbn-facts/:isbn13/reports` (role seller): one open report per shop and ISBN (sending again updates it and answers 200); `perUserFactsReport`, 10 a day per account (429 after).
- The seller can still publish while the report is open; the sheet keeps the source's facts until the owner corrects them.
- Model `IsbnFactsReport`: `id`, `isbn` (13 digits), `storeId`, `reportedById`, `fields` (non-empty list of fact names), `note`, `status` (`OPEN`, `CORRECTED`, `DISMISSED`), `createdAt`, `closedAt`, `closedById`.

### The owner corrects, once, for everyone

- The guichet's « À traiter » gains rows « Fiche à corriger », oldest first, one per ISBN with open reports: the title and ISBN, the facts reported and by how many shops, the notes, the wait. A chip « Fiches · N » filters them (`?kind=sheets`).
- « Corriger » opens the facts form filled with today's values (title, author, publisher, year, pages, language) and a required reason:
  - `PUT /v1/admin/isbn-facts/:isbn13` (`@Roles('ADMIN')`), in one transaction:
    - the stored facts become the corrected ones, `source` `ADMIN`, never asked again;
    - if an edition with that ISBN exists: its publisher, year, pages are set, and its work's title, author and language (for everyone, every edition of that work); `factsSource` `ADMIN`; the work's slug does **not** change (no broken link);
    - every open report of that ISBN becomes `CORRECTED`;
    - one journal entry `ISBN_FACTS_CORRECTED` (before, after, reason) through `AuditService.record`.
  - The 14-02 guard applies to the corrected title and author, like any book field.
- « Ignorer » (`POST /v1/admin/isbn-facts/:isbn13/dismiss`, optional reason): open reports become `DISMISSED`, journal `ISBN_FACTS_REPORT_DISMISSED`.
- The next seller typing that ISBN sees the corrected facts « D'après Binah ».

## Acceptance Criteria

- [x] 1. Given the studio's step 1, at 390 and 1440 px, then the ISBN field is the first field in reading and tab order, with its hint and « Pas d'ISBN ? » that moves the focus to the title.
- [x] 2. Given an ISBN of an edition Binah knows, when the seller types it, then the title, author, publisher, year, pages and language of that edition fill the fields, each one with a value read-only with « D'après le catalogue Binah », and Open Library is not asked (the fake source records 0 calls).
- [x] 3. Given an ISBN unknown to Binah that the fake Open Library knows (with 2 authors), when the seller types it, then the facts fill the fields with « D'après Open Library », the author reads « A, B », an `IsbnFacts` row is FOUND with its `/books/OL…M` key and `checkedAt`, and a second lookup of that ISBN makes no new call.
- [x] 4. Given source facts with no page count, then pages stays editable and every fact with a value is locked (`locked` lists exactly those).
- [x] 5. Given an ISBN the fake source does not know (404), or knows without an author, then `NONE`, « Nous ne connaissons pas cet ISBN : remplissez la fiche. », every field editable; the row is NONE and asked again only after 30 days.
- [x] 6. Given the process's budget spent, the account's own share spent (10 Open Library requests a minute per account, facts and covers together: about 2 new books a minute per seller in the studio, amended after review round 3), a source slower than 8 s, or a source error, then `UNKNOWN`, nothing stored, « Recherche impossible pour l'instant. » with « Réessayer », every field editable; while looking up, a skeleton shows (never an empty box).
- [x] 7. Given `IsbnFacts` FOUND for an ISBN, when a crafted body publishes that ISBN with another title (or author), then 409 `ISBN_OTHER_BOOK` naming the source's title and author, nothing written; with another publisher, year, pages or language, then the copy's edition holds the source's values — on the draft publish, `POST /v1/seller/listings` and `PATCH /v1/seller/listings/:id` alike.
- [x] 8. Given a publish with an ISBN never looked up, then the server looks it up first (fake source) and applies criterion 7; given `UNKNOWN` (source down, slow, or the process's budget spent), the body is used as typed, and that typed edition is checked later, by another shop's lookup; given the caller's own share spent, 429 `RATE_LIMITED`, nothing written (amended after review round 2).
- [x] 9. Given a copy published from source facts, then its new edition has `factsSource` `OPEN_LIBRARY` and `factsSourceId`; a French title found on `/en` is stored and shown as the source gave it (not translated); a second seller of that ISBN joins the same edition and work.
- [x] 10. Given no ISBN, then manual entry and publishing work as today and the edition is `SELLER`.
- [x] 11. Given facts filled from an ISBN, when the seller changes the ISBN, then « Changer d'ISBN efface la fiche remplie » asks first; « Changer » clears the locked facts and looks the new ISBN up; « Annuler » keeps everything. Erasing the ISBN unlocks the fields, keeping their values.
- [x] 12. Given locked facts, when the seller sends « Signaler une erreur » with « Titre » checked and a note, then 201, a row « Fiche à corriger » appears in « À traiter » with the title, ISBN, « Titre », 1 shop and the note; sending again from that shop answers 200 and keeps one report; a phone number in the note is refused with the 14-02 sentence; the 11th report of the day is 429; the seller still publishes meanwhile.
- [x] 13. Given open reports on an ISBN with an edition, when the admin corrects the title with a reason, then the work's title changes for every edition (its slug unchanged), the edition is `ADMIN`, the stored facts are `ADMIN` and never asked again, every open report is `CORRECTED`, and one `ISBN_FACTS_CORRECTED` journal entry holds before, after and reason, all in one transaction; the next seller typing that ISBN sees the corrected title « D'après Binah ». Without an edition, only the stored facts change. « Ignorer » makes them `DISMISSED` with `ISBN_FACTS_REPORT_DISMISSED`.
- [x] 14. Given the lookup and report routes, then signed out 401, a reader 403, another shop cannot read or change another shop's report; the admin routes answer 403 to a seller and a reader (roles coverage passes); an invalid ISBN is 400 `ISBN_INVALID`; the 11th lookup in a minute by one account is 429; below that, a lookup also answers `UNKNOWN` once the account's 10 Open Library requests of the minute are spent (3 to 6 a lookup, 1 a cover: amended after review round 3).
- [x] 15. Given the Open Library facts adapter, then only a valid ISBN-13 is ever put in a URL, only `openlibrary.org` is asked, a redirect to another host or path is refused (`UNKNOWN`), an author key not matching `OL\d+A` is never fetched, and no test reaches the network.
- [~] 16. Every new text in fr and en (12-07's checks), shadcn only (read-only `Input` with a lock icon, `Checkbox`, `Overlay`, `AlertOverlay`, no `title` tooltip, no native element); browser check at 390 and 1440 px, fr and en: an ISBN known by the catalogue, one found at Open Library (running app), one unknown, a report, then its correction on the guichet. — re-proof owed: the browser check below predates the merge of develop (14/12, which brought 10-03/15-06’s suspension band into the studio and « Toutes les boutiques » under the guichet); its texts and shadcn parts are proved by the verify (12-07’s checks), the browser pass at 390 and 1440 px is to redo on the merged branch.

## Edge Cases

- Two sellers look the same unknown ISBN up at once: one `IsbnFacts` row (upsert on the ISBN), one Open Library lookup at most per process minute budget.
- A catalogue edition made by a seller before this story (`SELLER`) is locked too: its values are shared by other shops' copies; a disagreement goes through « Signaler une erreur ».
- The source's title equals an existing work's title with the same author: the new edition joins that work (rule 3); with another author: a new work. Never a merge of two works.
- The source gives a year outside 1450 … next year, or pages ≤ 0 or > 10 000: that fact is null (editable).
- A draft opened before this story (no `isbnLookup`): the studio looks its ISBN up when step 1 opens.
- The owner corrects an ISBN whose stored facts were `NONE`: the row becomes `ADMIN` with the corrected facts, and the next seller gets them.
- A report on an ISBN whose edition is deleted meanwhile: the report stays on the ISBN; correcting it changes the stored facts only.

## UX

- Board `Vendeur-ajout*` step 1, with the ISBN moved to the top; the lock icon and the source line in `text-ink-2`; read-only fields keep their border (`ui-inputs-border-only`), not greyed out, so they stay readable.
- The guichet row follows `desk-row.tsx` (`KindAndWait`, the actions on the right; one column on a phone).
- Messages `isbnFirst.*` (studio) and `adminDesk.sheets.*` (guichet), fr and en.

## Questions

- None blocking. Assumptions are in `plan.md` › Decisions.

## Out of Scope

- Scanning the barcode with the camera (later).
- Wikidata and BnF as fallbacks for facts (later; Open Library only here).
- Telling the reporting seller when their report is corrected (later).
- Re-checking old `SELLER` editions against Open Library (later, a job like 15-05's).
- The subtitle (`subtitle`) and the format (`physical_format`): not read.
