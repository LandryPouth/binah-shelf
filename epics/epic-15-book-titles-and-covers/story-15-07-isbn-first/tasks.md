# Tasks — Story 15-07

## Status: done

## Pre-Implementation

- [x] Branch from `story-15-06-one-studio-with-autosaved-draft` with `story-15-05-titles-from-open-data` merged (or `develop` once 15-01, 15-05 and 15-06 landed)
- [x] Read `spec.md`, `plan.md`, the epic index (owner decisions 1, 2, 3, 6, 10 and 11)

## Implementation

- [x] Migration `isbn_facts` (enums, `BookEdition.factsSource`/`factsSourceId`, `IsbnFacts`, `IsbnFactsReport`) with rollback and its test
- [x] Move 15-05's Open Library edition reader into `common/open-library/`; `OpenLibraryFacts` adapter (red tests first)
- [x] `IsbnFactsService.lookup` (catalogue → stored → source), `GET /v1/seller/editions/by-isbn` (red tests first)
- [x] The lock in `book-resolution.ts` and the lookup-before-transaction on publish, create and update (red tests first)
- [x] Reports: model, route, limit, guard (red tests first)
- [x] Admin: rows, correction and dismissal with journal (red tests first)
- [x] Web studio step 1: ISBN first, `useIsbnLookup`, states, locks, change-ISBN overlay, draft `isbnLookup`
- [x] Web report overlay; guichet row, chip, correction form
- [x] Messages fr/en; `docs/product/business-rules.md`, `docs/product/data-sources.md`

## Validation

- [x] Commands of `plan.md` green, through `heavy ai-flow verify --story` (re-proved after the merge of develop, 14/12, on a private test database)

## Acceptance Traceability

1. apps/web/__tests__/listing-studio.test.tsx::criterion 1: the ISBN is the book step's first field, with where to find it; « Pas d'ISBN ? » goes to the title
2. apps/api/test/isbn-facts.e2e-spec.ts::criterion 2: an ISBN of an edition Binah knows is CATALOGUE, its facts locked, Open Library never asked
3. apps/api/test/isbn-facts.e2e-spec.ts::criterion 3: an ISBN the source knows is FOUND with « A, B », kept with its key and date, never asked again
4. apps/api/test/isbn-facts.e2e-spec.ts::criterion 4: facts without a page count lock exactly the facts with a value
5. apps/api/test/isbn-facts.e2e-spec.ts::criterion 5: an ISBN nobody knows is NONE, kept, and asked again only after 30 days
6. apps/api/test/isbn-facts.e2e-spec.ts::criterion 6: the source down, slow or past its budget is UNKNOWN, nothing kept; not configured, nothing asked
7. apps/api/test/isbn-facts.e2e-spec.ts::criterion 7: with FOUND facts, another title or author is 409 ISBN_OTHER_BOOK, nothing written; the other facts are the source's — create, update and draft publish alike
8. apps/api/test/isbn-facts.e2e-spec.ts::criterion 8: an ISBN never looked up is looked up before the write; UNKNOWN leaves the body as typed
9. apps/api/test/isbn-facts.e2e-spec.ts::criterion 9: a copy from source facts makes an OPEN_LIBRARY edition with its key; a French title on /en is kept as given; a second shop joins it
10. apps/api/test/isbn-facts.e2e-spec.ts::criterion 10: without an ISBN, manual entry works as today and the edition is SELLER
11. apps/web/__tests__/listing-studio.test.tsx::criterion 11: changing a locked ISBN asks first; « Changer » clears what it filled, « Annuler » keeps all
12. apps/api/test/isbn-facts.e2e-spec.ts::criterion 12: « Signaler une erreur » is 201, 200 again from the same shop (one report), guarded, and 10 a day; the seller still publishes
13. apps/api/test/isbn-facts.e2e-spec.ts::criterion 13: « Corriger » with a reason changes the work for every edition (slug kept), journals once, closes the reports; next lookups say « D’après Binah »
14. apps/api/test/isbn-facts.e2e-spec.ts::criterion 14: roles, shops apart, invalid ISBN, and the 11th lookup in a minute is 429
15. apps/api/src/catalog/isbn-facts/open-library-facts.spec.ts::15. a redirect to another host, scheme or path is refused: unavailable (UNKNOWN, never stored as none), nothing else asked
16. Browser check (cdt), recorded in `## Result` (before the merge of develop; to redo on the merged branch, see « After the merge of develop »).

## Human to-do

None required to ship (`OPEN_LIBRARY_CONTACT` is already a 15-01 deploy line).
- [ ] (later) Optional cleanup: drop the scratch databases `binah18_test`, `binah18_browser` and `binah35_test` once the story has landed.

## Result

**What changed.** ISBN first in the studio: a lookup (catalogue, then a cache by ISBN, then Open Library through the shared reader, 8 s deadline) fills and locks the facts. The server locks them again on the draft publish, create and update (409 `ISBN_OTHER_BOOK`). « Signaler une erreur » and the guichet's « Fiche à corriger » (correct with a journaled reason, or dismiss). Owner's rule of 13/12: the catalogue is written at publish only; a lookup or a draft creates no edition.

**Review rounds 2 and 3 (fixed, see plan.md).**
- Round 2: each account's share of Open Library (10 requests a minute, counted as sent, covers included); a write stopped by the caller's own share is 429 `RATE_LIMITED`; the automatic check of a `SELLER` edition (« Vérification automatique ») on the process's budget only, never failing the lookup; the ISBN's facts lock as an advisory lock (publish shared, correction exclusive); a draft saved meanwhile with another ISBN is 409 `DRAFT_CHANGED`.
- Round 3: a title typed first that is another book's settles (no endless skeleton), titles folded like the server; « Publier » answered `DRAFT_CHANGED` shows the draft as it now is; the automatic check runs after the answer, with a 15 min per-ISBN back-off after UNKNOWN; criteria 6, 8 and 14 amended (about 2 new books a minute per seller, facts and cover together, proved in the covers e2e); the edge cases tested.

**After the merge of develop (14/12, merge `6fd6a2d5`, develop at `379f6795`).**
- Conflicts kept both sides. Modules (admin, catalog, listings) list 15-07's isbn-facts parts with 10-03, 11-04 and 16-03's. The guichet shows « Fiche à corriger » plus « Toutes les boutiques ». The studio keeps 10-03/15-06's suspension band: a write refused with `SHOP_NOT_APPROVED` reads the suspension (`refused()`), and the ISBN lookup's `NOT_APPROVED` now does the same. Messages are the union of both sides.
- Migrations renamed after develop's `20261214160000_listing_draft`, which creates `ListingDraft` (`draft_isbn_lookup` ran before it): `20261214180000_isbn_facts` and `20261214180100_draft_isbn_lookup`. Both are idempotent (types and constraint guarded, `IF NOT EXISTS` elsewhere), so a database that applied them under their first names runs them again as a no-op (checked on the private DB). Their rollbacks are renamed with them and forget either name.
- `ISBN_FACTS_CORRECTED` and `ISBN_FACTS_REPORT_DISMISSED` added to the journal's kinds (API `journal-kinds.ts`, `@binah/shared` `audit.ts`) and labels (fr, en).
- Proof:
  - Private test database `binah35_test`, migrated with an explicit URL.
  - Targeted API e2e (isbn-facts, drafts, seller-listings, both migration specs): 69/69.
  - Targeted web and API unit tests green.
  - `heavy ai-flow verify --story` green in one run, on that database (typecheck, test, lint, lint:deps; evidence `.coding-flow/runs/2026-12-14T13-05-30-312Z-verify.json`).
  - The merge commit's hook failed once on `listing-photos.test.tsx` under full load (a timing wait; the file passed 3 times alone) and passed on the retry.
- **Owed:** the browser check of criterion 16 on the merged branch, at 390 and 1440 px: the studio's ISBN-first step with a suspended shop's band, and the guichet's « Fiche à corriger » above « Toutes les boutiques ».

**Validation.**
- Closing verify after review round 3: `heavy ai-flow verify --story` green, one run (typecheck, test 1,121 s, lint, lint:deps; evidence `.coding-flow/runs/2026-12-14T05-11-37-890Z-verify.json`). Coverage: evidence (no lcov emitted).
- Earlier: `heavy ai-flow verify --story` green on the fourth run before review (evidence `.coding-flow/runs/2026-12-13T23-45-39-325Z-verify.json`).
- Run 1: `no-reference-moderation` checked `BookEdition`'s exact columns; 15-07's two provenance columns added, as 15-05 did.
- Run 2: a hard-coded « ISBN » in two guichet components; moved to the messages.
- Run 3: `shops.e2e-spec` « two drafts at once » (a 03-01 race this story does not touch) failed under load. It passed alone twice and in run 4.

**Browser check (criterion 16).** On a copy of the dev DB, `binah18_browser`, migrated; the dev DB was untouched. Existing accounts with a scratch password set in the copy only. One tab, closed after.
- **390 px, fr:**
  - ISBN first, with its hint; « Pas d'ISBN ? » focuses the title.
  - Catalogue hit: filled, read-only with the lock, « D'après le catalogue Binah ». The only catalogue ISBN in the dev data had a bad check digit; it was fixed in the copy only.
  - The lock survives a reload (the draft's `isbnLookup`).
  - Changing it opens « Changer d'ISBN efface la fiche remplie » as a bottom drawer.
  - Open Library hit 9781544512280: title « Can't Hurt Me » as given, author, publisher, year and pages locked, « D'après Open Library ». Served from a FOUND row seeded in the copy's cache: the live Open Library answers in 30–40 s from this machine, past the 8 s deadline (story 15-08).
  - A valid unknown ISBN typed by hand, asked live: timed out, so « Recherche impossible pour l'instant » with « Réessayer », everything editable.
  - A NONE answer (seeded): « Nous ne connaissons pas cet ISBN : remplissez la fiche. ».
  - Erasing the ISBN unlocks the fields and keeps their values.
  - « Signaler une erreur »: overlay with checkboxes, « Envoyer » disabled until a fact is checked, 201 and the thank-you toast.
- **1440 px, en:** « No ISBN? », « From Open Library », « Report a mistake », title not translated.
- **Admin, 1440 px fr:** « Fiches · 1 », the row (title, ISBN, « Titre », « Signalé par 1 boutique », the note). « Corriger » refuses an empty reason, then saves: 204, facts `ADMIN`, report `CORRECTED`, queue empty.
- **Admin, 390 px en:** empty guichet, no horizontal overflow.
- No console errors.
- Found and fixed: the 15-06 line « Tout reste modifiable » showed next to a lock (now hidden, with a test).

**Browser check after review round 3 (not done: tooling).** The case « a title typed first, then an ISBN found with another title » at 390 px, on `binah18_browser` (servers up through `binah-heavy binah-serve`, a scratch password on an existing seller in the copy only, no account created). Neither agents' browser (Chromium, then Chrome) opened its DevTools port 9222, even from Windows. Chrome on the Android emulator did not answer either (port 9333). Emulator stopped, servers stopped. The case is proved by the two studio Vitest tests of round 3 (another title: no skeleton, nothing locked; the same title with a straight apostrophe: filled and locked).

**Remaining risks.**
- `POST /v1/seller/listings` with `publish:false` (not used by the studio) still creates an edition, as 04-07 does, with the lock applied.
- The live Open Library is too slow for the 8 s deadline from here (15-08).
- `shops.e2e-spec` is flaky under load.
- The round-3 mismatch case was not seen in a browser (above).
- The automatic check's back-off lives in the process's memory: a restart asks again once (within the budget).

