# Plan — Story 15-07

## Implementation Context

- Execution mode: `STRICT`. A lock that only the server can hold (a crafted body must not change shared facts), a new admin write route over shared catalogue rows (journaled), a migration, a new seller report route, and a server-side fetch to an outside host. TDD for: the lookup order and its states, the lock on all three write routes, the facts adapter's URL and redirect rules, the report rules (one open per shop, limit, guard), the correction transaction, roles.
- Branch: born from `story-15-06-one-studio-with-autosaved-draft` with `story-15-05-titles-from-open-data` merged in (it needs 15-01's covers, 15-05's `common/open-library` and edition reader, and 15-06's studio). When those land, merge `develop` first.
- Targets:
  - **Migration `isbn_facts`:**
    - enum `BookFactsSource` (`SELLER`, `OPEN_LIBRARY`, `ADMIN`); `BookEdition.factsSource` (default `SELLER`, every existing row) and `factsSourceId` (nullable, CHECK `^/books/OL[0-9]{1,12}M$` when set);
    - table `IsbnFacts` (`isbn` PK, CHECK 13 digits; `status` `FOUND` | `NONE`; `source` `OPEN_LIBRARY` | `ADMIN` (null when NONE); `sourceId`; `title`, `author`, `publisher`, `publishedYear`, `pages`, `language` (CHECKs: lengths as `Book`/`BookEdition`, ISO 639-1, year and pages ranges); CHECK FOUND ⇒ title and author not null; `checkedAt`, `updatedAt`);
    - enum `IsbnFactsReportStatus`; table `IsbnFactsReport` (FKs `Store`, `User` `ON DELETE CASCADE` for the store, `SET NULL` for the reporter and closer; `fields text[]` non-empty CHECK, values among the six fact names; `note` ≤ 300; partial unique index `(isbn, storeId) WHERE status = 'OPEN'`; index `(status, createdAt)`);
    - rollback file and its migration test (up, rollback, up).
  - **API, `catalog`** (it owns `Book`, `BookEdition` and now `IsbnFacts`, `IsbnFactsReport`):
    - `catalog/isbn-facts/`: port `BookFactsSource.find(isbn13, deadline)` → `Facts | null` or throws `Unavailable`; adapter `OpenLibraryFacts` (reuses 15-05's budget and identity, `publishedTitle`, `openLibraryLanguage`, the `/isbn/{isbn}.json` redirect rule — move the edition reader into `common/open-library/open-library-editions.ts` so both 15-05 and 15-07 use one copy); `IsbnFactsService.lookup(isbn13)` (catalogue → stored → source; upsert; 30-day NONE), `factsFor(tx, isbn13)` (what the lock reads), `report(...)`, `correct(...)`, `dismiss(...)`;
    - `book-resolution.ts`: rule 1b — no catalogue edition and FOUND facts: replace publisher, year, pages, language with the facts; title or author differing → 409 `ISBN_OTHER_BOOK` with `facts`; the new edition gets `factsSource`/`factsSourceId`;
    - the publish, create and update paths (15-06's drafts service, `SellerListingsService`, `MyListingsService`) call `lookup` **before** opening their transaction when the ISBN has no catalogue edition and no stored row; inside the transaction they only read (`factsFor`), never fetch;
    - `GET /v1/seller/editions/by-isbn` (controller in `listings` beside 15-01's cover route, reading `catalog/public` and 15-01's cover service), `POST /v1/seller/isbn-facts/:isbn/reports`;
    - `PER_USER_LIMITS.perUserIsbnLookup` (10 a minute, as 15-01's cover lookups) and `perUserFactsReport` (10 a day); error codes in the shared list and the `errors` catalogue fr/en.
  - **API, `admin`:** `isbn-facts.controller.ts` (`@Roles('ADMIN')` on the class): `GET /v1/admin/isbn-facts/reports` (the guichet's rows), `PUT /v1/admin/isbn-facts/:isbn` (correct, reason required), `POST /v1/admin/isbn-facts/:isbn/dismiss`; journal through `AuditService.record` in the same transaction; `roles-coverage.spec.ts` names them.
  - **Web:**
    - studio step 1 (`components/seller/studio/*`, `book-fields.tsx`): ISBN first, `useIsbnLookup` (debounced on a complete valid ISBN, abortable), the four states, read-only facts with the lock and the source line, the change-ISBN `AlertOverlay`, the draft's `isbnLookup`;
    - `components/seller/report-facts.tsx` (`Overlay`, `Checkbox`, note with 14-02's guard message);
    - guichet: `desk.tsx` rows « Fiche à corriger », chip « Fiches », `?kind=sheets`, `components/admin/facts-correction.tsx` (`Overlay` form, reason required), « Ignorer »;
    - messages `isbnFirst.*`, `adminDesk.sheets.*`, fr and en.
  - **Docs:** `docs/product/business-rules.md` (a book's facts from an ISBN are shared and locked; corrected by the owner only); `docs/product/data-sources.md` (Open Library facts: CC0, no attribution duty, source kept on the edition).

## Decisions

- **Studio lookup guards (web):** a book picked from the title suggestions (`fromEditionId` set) is already the catalogue's answer, so it is not looked up again and stays editable as in 15-06. A lookup answer whose title differs from a title already typed overwrites nothing and locks nothing; the publish's `ISBN_OTHER_BOOK` (server lock) says it, with « C'est ce livre ». Title and author are hidden while looking up only when both are empty.
- **Guichet:** « Fiches · N » is a third chip (`?kind=sheets`), and its rows sit in « Tout » with the shops and callbacks, the oldest first. The correction form carries every fact, and the reason is required (server: `FACTS_REASON_MAX` 500).

- **Owner 13/12: catalogue written at publish only.** Book facts enter the catalogue (`Book`, `BookEdition`) only when a copy is written by a seller's publish path, never from a lookup or a studio draft. `IsbnFacts` is a lookup cache keyed by ISBN, separate from the catalogue: it only spares a second Open Library call. The edition with `factsSource` `OPEN_LIBRARY` is created inside the publish transaction (`resolveBook`, rule 1b); once published, the next seller typing that ISBN gets CATALOGUE with no call (only the first seller pays the Open Library cost). Covers are out of scope: 15-08 moves the cover fetch to the background and its Cloudinary copy to publish time; 15-01's cover code is left as it is. Left as is and named for the reviewer: `POST /v1/seller/listings` with `publish: false` (the pre-studio route, not used by the studio) still makes an edition as 04-07 does, the lock applied.
- **`by-isbn` answers the facts only, without `cover`** (the spec's shape had one): per the owner's rule a lookup copies nothing to Cloudinary, and the studio keeps 15-01's own cover route and hook, untouched, until 15-08.
- **Shared Open Library reader** (`common/open-library/open-library-editions.ts`): the title links (15-05) and the facts share the URL, redirect and budget rules; the facts take the whole budget share, the background job half.
- **The facts adapter returns null (NONE) when the edition has no title or no author**: FOUND always means both (CHECK `IsbnFacts_found_complete`).
- **`IsbnFactsModule` with no controller:** the guichet imports it alone (importing `CatalogModule` would put the public catalogue routes in the admin space, roles coverage). The dependency rule `admin-no-catalog-listings` now lets `admin` reach `catalog/public` only.
- **The draft's `isbnLookup`** is its own column (`ListingDraft.isbnLookup`, additive migration `20261214091000_draft_isbn_lookup`) rather than a key of the `book` JSON, so the create body built from `book` never carries it.
- **Plan files taken without merging `develop`**: the plan branch was cut from a newer develop; only the story folder and the epic index line were brought. `develop` is merged when the stacked bases (15-01, 15-05, 15-06) land.

- **Decision (owner 13/12): the ISBN is the first field;** a known ISBN fills the book's facts and locks them; the seller keeps the copy's condition, price, description and photos; no ISBN or an unknown one: manual entry as today.
- **Decision (owner 13/12): wrong facts go through « Signaler une erreur »;** the owner corrects them on the guichet, once, for everyone, journaled; the seller can still publish meanwhile. This is a correction desk after the fact, not a validation queue: decision 6 (no admin validation queue) still holds, nothing waits for the owner.
- **Decision (owner 13/12): runs right after 15-06,** before the rest of epic 11 (11-05 « Mettre en vente » opens this studio).
- **The lock is the server's, not the form's.** The studio's read-only fields are UX; the publish, create and update routes take the facts from the catalogue or `IsbnFacts`, whatever the body says. Title and author differing stay a 409 (`ISBN_OTHER_BOOK`, today's code and sentence) rather than a silent replace, because they decide the work.
- **Facts stored by ISBN, not on `BookEdition`,** like 15-01's `EditionCover`: the studio looks them up before the edition exists. Once an edition exists, the catalogue wins (lookup order), and its provenance stays on the edition (`factsSource`, `factsSourceId`).
- **No network inside a transaction.** The lookup runs before the write transaction; inside, only stored rows are read.
- **Assumption (owner 13/12, recommended option): Open Library only.** Wikidata and BnF as fallbacks are later: local editions are rarely in any of them, and 15-05 already reads Wikidata for titles only.
- **Assumption: FOUND needs a title and an author;** without both the seller types the sheet (`NONE`). Other facts are locked only when the source gives them.
- **Assumption: several authors joined with « , », at most 3** (`Book.author` is one text). No « et al. ».
- **Assumption: the subtitle is not appended** to the title, and the format is not read (Open Library's `physical_format` is free text).
- **Assumption: a catalogue edition made by a seller before this story is locked too.** Its values are already shared (rule 1 never replaces them); a disagreement is a report.
- **Assumption: the admin's correction keeps the work's slug** (no broken link, no redirect table); search follows the new title through the generated columns.
- **Assumption: a correction of the title changes the work for all its editions** (the title lives on `Book`); the owner sees the editions count in the form before saving.
- **Assumption: limits.** Lookups 10 a minute per account (as 15-01's covers), reports 10 a day per account, one open report per shop and ISBN.
- **Assumption: no notification to the reporter** when the report is corrected or dismissed (later).
- **Review round 1 (P1): source facts pass 14-02's guard twice.** The Open Library adapter and `IsbnFactsService.keep` (any source, `guardedFacts`): a title or author with contact details is no answer (NONE, the seller types the sheet), such a publisher is dropped (null, editable).
- **Review round 1 (P1): each account has a share of the source.** `AccountAllowances`: 6 Open Library requests a minute per account (of the process's 15), taken before the shared budget, on every route that looks up (lookup, create, PATCH, draft publish): past it, UNKNOWN for that account only. This bounds what PATCH and draft publish can spend without a new per-route limit (their own limits stay as they were). `prepare` runs only for the caller's approved shop and its own copy or draft: another shop's id, or an unknown one, asks nothing (403/404 as before).
- **Review round 1 (P1): an edition typed while the source was down is checked once, not trusted forever.** A `SELLER` edition made by a shop, with no stored facts (or NONE past 30 days), is looked up at the next lookup by another shop (within that account's share). The source agreeing: nothing more; disagreeing on title or author: an open report « Vérification automatique » (no reporter) reaches the guichet's « Fiche à corriger », so the owner corrects it once for everyone. The catalogue's answer stays the edition's meanwhile (no automatic rewrite of a published work, the owner decides). Catalogue editions without a shop (seeded) are never re-asked (criterion 2).
- **Review round 1 (P2): a refused redirect is unavailable** (UNKNOWN, nothing kept, retried later), as criterion 15 says, for facts and title links alike.
- **Review round 1 (P2): the correction and a publish queue on the `IsbnFacts` row**: `FOR SHARE` in `withSourceFacts`, `FOR UPDATE` in `correct` before reading the edition, so a correction made while a publish holds the old facts corrects the edition it made.
- **Review round 1 (P3): `publish: false` keeps writing an edition.** `Listing.editionId` is required (every copy names an edition, story 04-01): a draft copy without one would need a schema change outside this story. The studio's drafts (`ListingDraft`, 15-06) write nothing to the catalogue before « Publier »; `publish: false` is the API's own draft copy, and it goes through the same lock (rule 1b), so it cannot write facts other than the source's.
- **Review round 1 (P3): a book picked from the title suggestions stays editable.** 15-06 keeps « Tout reste modifiable » after a pick (an edited title is another book, the hint dropped, tested); the server holds the ISBN: an edited title on a picked edition's ISBN is 409 `ISBN_OTHER_BOOK` with « C'est ce livre ».
- **Review round 1 (P3): a locked ISBN is read-only.** « Changer l'ISBN » asks first, then clears the ISBN and the facts it filled and gives the field back; « Pas d'ISBN ? » erases it and unlocks the facts, values kept (criterion 11). No overlay per keystroke.
- **Review round 1 (P3): only a typed edition gives up its ISBN** on an edit of its only copy (`ownedAlone` asks `factsSource = SELLER`); an OPEN_LIBRARY or ADMIN edition answers 409. A correction whose title and author are another work's is 409 `FACTS_SAME_AS_OTHER_BOOK`, nothing written.

## Test Plan

- Unit: `OpenLibraryFacts` with a fake `fetch` (URL from digits only, redirect host/path rule, author keys, 3 authors max, year and pages ranges, title kept as given, 8 s, budget → `Unavailable`); `IsbnFactsService.lookup` order and storage (fake source, call counts, NONE after 30 days with a fake clock).
- API e2e: `by-isbn` four states and `locked`; the lock on draft publish, `POST /v1/seller/listings`, `PATCH /v1/seller/listings/:id` with crafted bodies; lookup-before-publish; provenance on the new edition; reports (201, 200 again, guard, 429, roles); correction and dismissal (transaction, journal, reports closed, slug unchanged, next lookup `ADMIN`); roles 401/403 on every route.
- Migration test: up, rollback, up.
- Web Vitest: ISBN first in tab order; the four states and the skeleton; read-only facts with lock and source line; change-ISBN `AlertOverlay`; erase unlocks; the report overlay; the guichet row, chip and correction form; no native element; fr/en.
- Browser check (cdt, 390 and 1440 px, fr and en), criterion 16, on a private copy of the dev DB; one real Open Library call allowed in the running app.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1–15 | | see `tasks.md` |
| 16 | browser check | see `tasks.md` |

### Round 1 — FAIL (security / bypass) — 2 P1

- [x] P1 `catalog/book-resolution.ts` (`withSourceFacts` ~127-151), `catalog/isbn-facts/open-library-facts.ts:59` — Open Library facts (publisher, and title/author) skip 14-02's anti-contact guard; a wiki-edited publisher « WhatsApp 6 99… » lands in `BookEdition.publisher`, public — fix: pass source facts through the `PlainText` guard (`reasonOf` / `CONTACT_KINDS`) in the adapter or `keep()`: flagged publisher → null (editable), flagged title or author → NONE; e2e: a source publisher with a phone, create, the edition does not keep it.
- [x] P1 `listings/my-listings.service.ts:151-152`, `listings/drafts/drafts.service.ts:250-253`, `seller-listings.controller.ts:88`, `drafts.controller.ts:97` — `prepare` runs before ownership/shop checks and PATCH/draft publish have no per-user limit: one seller drains the shared Open Library budget (up to 6 units a lookup, 15 a minute) with PATCH on random ids, every lookup goes UNKNOWN, then they publish a known ISBN with a false title → a SELLER edition that becomes CATALOGUE and locks everyone on the false title — fix: load draft/listing by `storeId` before `prepare`; per-user limit on PATCH and draft publish (or count `prepare` lookups in `perUserIsbnLookup`); count budget units per account; mark an edition created under UNKNOWN for a later re-check (and never let it lock others until checked, or let the later FOUND win) with tests.
- [x] P2 `common/open-library/open-library-editions.ts:174-181`, `open-library-facts.ts:50`, test `open-library-facts.spec.ts:125` — a refused redirect returns null (NONE, stored 30 days) where criterion 15 says UNKNOWN — fix: throw `OpenLibraryUnavailable`, adjust the test.
- [x] P2 `isbn-facts.service.ts:223-238`, `book-resolution.ts` (`withSourceFacts`) — race: admin correction vs a publish reading the old `IsbnFacts`; the edition is created with the wrong facts and the correction is lost, reports closed — fix: `SELECT … FOR SHARE` on `IsbnFacts` in `withSourceFacts`, `FOR UPDATE` (or upsert first) in `correct`; test.
- [x] P3 `book-resolution.ts` (`editionOf`) — a reused ISBN-less edition (or a `fromEditionId` without ISBN) keeps `factsSource` SELLER and its own publisher — fix: set `factsSource`/`factsSourceId` and source facts when FOUND facts exist and the ISBN is filled.
- [~] P3 `POST /v1/seller/listings` `publish:false` still writes an edition outside publish — fix: defer `resolveBook` to publish (owner rule « catalogue written at publish only »), or record why not in Decisions. — set aside: `Listing.editionId` is required (schema change outside the story); the lock holds there too (Decisions).
- [x] P3 admin correction to the title/author of another work creates two works with the same normalised key — fix: 409 (or a warning in the form) when the corrected key matches another work.
- [x] P3 `rollbacks/20261214091000_draft_isbn_lookup.down.sql` — no up/down/up test — fix: add it as for `isbn_facts`.
- [x] P3 no test of PATCH « only copy » (`leaving` + `ownedAlone`) on an OPEN_LIBRARY/ADMIN edition with another title — fix: e2e expecting 409.
- [x] P3 `listing-studio.tsx:256-260` — the first keystroke on a locked ISBN opens the AlertOverlay with a one-character change, following keystrokes are lost (the flow, not the tool) — fix: open the overlay on a deliberate « Changer l'ISBN » action (or on blur / a complete ISBN), never per keystroke; test.
- [~] P3 a book picked from title suggestions stays editable (UI gap with criterion 2; server holds) — fix: show the catalogue lock for a picked edition too, or record the decision. — set aside: 15-06 keeps a pick editable, the server's ISBN lock answers (Decisions).
- [x] P3 `8221b3f2` after the green verify — fix: covered by the closing verify.
