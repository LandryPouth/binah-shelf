# Plan — Story 04-07

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a new migration `<timestamp>_optional_genre_language` (after `20261205100000_refused_isbn` and any landed one) + `apps/api/prisma/rollbacks/<same>.down.sql`;
- `apps/api/src/catalog/`: a new `book-resolution.ts` (find or create the work and edition, inside a given transaction, exported through `catalog/public`), `seller-editions.service.ts` (suggestions, unchanged rule set for now), `isbn.ts`, `price-range.ts` (work + condition), `search.service.ts` / `search-filters.ts` / `book-page.ts` / `home.service.ts` (null rayon and language only);
- removed: `catalog/edition-proposals.ts`, `catalog/edition-proposal.dto.ts`, `catalog/similar-references.ts` (unless 04-05's desk still imports it: then keep it until 04-08), the propose and patch routes of `listings/seller-editions.controller.ts`;
- `apps/api/src/listings/{seller-listings.dto,seller-listings.service,my-listings.service,listing-rules}.ts` (`book` instead of `editionId`, description optional for every condition, photo required to publish for every condition, edit of the book fields);
- `packages/shared` `LISTING_RULES` / `PHOTO_RULES` (the web's copy of the rules);
- web: `apps/web/components/seller/{listing-form,listing-editor,copy-fields,listing-photos,listing-preview,price-hint}.tsx`, a new `book-fields.tsx` (title with suggestions, author, the optional disclosure) replacing `edition-picker.tsx` and `reference-fields.tsx`; removed `edition-proposal.tsx`, `lib/edition-proposals.ts`; `lib/seller-listings.ts`, `lib/my-books.ts`, `messages/fr.json` (`listingForm`; `editionProposal` goes);
- boards: `docs/design/maquette/Vendeur-ajout.dc.html`, `Vendeur-ajout-mobile.dc.html` (and the online canvas);
- tests: `apps/api/test/seller-listings.e2e-spec.ts`, `my-books.e2e-spec.ts`, `listing-photos.e2e-spec.ts`, `search.e2e-spec.ts` (null facets), new `apps/api/src/catalog/book-resolution.spec.ts`; `apps/web/__tests__/{listing-form,my-books,listing-photos}.test.tsx`; `edition-proposals.e2e-spec.ts` and `edition-proposal.test.tsx` deleted with the flow (`trash`).

Search anchors: `editionId` in `CreateListingDto`, `PHOTO_OPTIONAL_FOR`, `DEFECTS_REQUIRED_FOR`, `proposeEdition`, `isbnExists`, `ISBN_UNDER_REVIEW`, `binah_normalise`, 04-04's slug writer, `"rayon"::text`, `Book_language_iso`.

Execution mode: `STRICT`. The migration touches every reader path. A new write path lets any approved shop create shared catalogue rows with no review. Scout pre-step: `yes`, every reader of `rayon` and `language`: `rg -n "rayon|language" apps/api/src apps/web/app apps/web/components apps/api/prisma/seed.ts`.

Avoid: the admin desk and its routes, the reference statuses and their data (04-08); the search's grouping and the book page's layout (04-09, 04-10). Only make them null-safe here.

Validation focus: book resolution is deterministic and runs inside the listing's transaction; a shop never overwrites a shared non-null field; the ISBN uniqueness race (two creates of one new ISBN → one wins, the other answers 409 `ISBN_OTHER_BOOK` or joins); ownership on edit (404 on another shop's copy); orphan cleanup deletes only an edition or work with no copy at all; null-safe readers; rollback script.

## Security Questions (for the STRICT review)

- Can a shop change what another shop's copy shows? Only by filling a blank, never by replacing a value. Test it.
- Are `fromEditionId` and any id in the body only hints, checked server-side? An unknown id is ignored and rule 3 applies.
- Text fields: `ListingText` bounds and forbidden characters. They are rendered as text, never as HTML.
- Can a shop delete another shop's work through an edit? Deletion only applies to an edition or work with zero copies, checked in the same transaction under `FOR UPDATE`.

## Decisions

- **Décidé par le propriétaire le 05/12/2026** (epic index, « Simplification »): no review of book sheets; a copy is online on publish; required title, author, price, condition, 1 photo; everything else optional; quantity 1 by default; no plan or subscription gate (MVP).
- **A1, décidé par le propriétaire le 05/12/2026:** a copy joins an existing book only by a known ISBN, an untouched suggestion, or the same title and author ignoring accents, case and spaces; any other edit of the title or author makes a separate book (a separate card).
- **A2, décidé par le propriétaire le 05/12/2026:** « Garder en brouillon » stays next to « Publier sur ma vitrine »; a draft needs no photo and is never public.
- **A3, décidé par le propriétaire le 05/12/2026:** a shop can change the book fields of a published copy; the change may move the copy to another book; the copy keeps its id and its readers' shelves.
- **Boards approuvés par le propriétaire le 05/12/2026** (Vendeur-ajout, Vendeur-ajout-mobile, Vendeur-ajout-isbn-mobile, tels que dessinés, commit dea4666). Confirmé avec eux : la vue d'édition est le même formulaire prérempli sous « Modifier le livre », sans board à part ; l'avis d'ISBN d'un autre livre n'a qu'un bouton, « C'est ce livre » ; la section 04 « Remise » garde ses interrupteurs comme cible de la maquette, l'app montre toujours « à venir » ; la section 02 suit l'ordre de la spec (Prix, Quantité, État, description, référence).
- Resolution order ISBN → unchanged suggestion → same normalised title and author → new. Reason: deterministic, never merges different books, needs no human. A duplicate stays two cards, which the owner accepts.
- Fill blanks only on shared rows. Reason: nobody reviews, so no shop may change what another shop's buyers read.
- `rayon` and `language` become nullable, not defaulted. Reason: vault rule *ui-no-fake-data*: an unknown genre must not show « Romans ».
- The price hint is computed per work, not per edition. Reason: free-typed editions would leave each edition with a single shop.
- « Format » (broché, poche, relié) is not asked: it is not on the owner's list. Existing values stay and still show.
- `proposedByStoreId` is kept and written for every work or edition a shop creates (provenance for epic 10). It is never shown and never a gate.
- **Orphan cleanup** deletes an edition, then its work, only when a shop created it (`proposedByStoreId` set) and no copy is left; the catalogue's own rows (seeded, desk-approved, no creating shop) stay even when empty. Reading of « a work or edition left with no copy is deleted »: the catalogue's rows are suggestions for every shop, and deleting them on one shop's edit would lose them. The edition is locked `FOR UPDATE` before the copy (the desk's order), so a desk decision comes wholly before or after.
- **Author bound stays 200** (`REFERENCE_RULES.authorMax`, what 04-04 really shipped and what the desk checks), not the spec's « ≤ 120 »: one rule for both sides.
- **A known ISBN on another shop's reference still pending (04-04 data)** counts as known: a matching title joins it and waits with it; another title gets 409 `ISBN_OTHER_BOOK`, without naming that book (review P3-1: a pending reference is its shop's alone). Pending references stay until 04-08.
- **`Book` has no creator column**: only the edition records `proposedByStoreId`; a work is deleted when its last edition goes and it has no copy, whoever made it, only after one of its shop-created editions emptied.
- **Price-range route** stays keyed by an edition id (`GET /v1/seller/editions/{id}/price-range`) and answers for that edition's work. No new route; the web asks with the suggestion tapped or the copy's edition.
- **The guichet's correction (04-05)** keeps `reference-fields.tsx` and the reference rules (`lib/edition-proposals.ts`, now only those), their messages moved from `editionProposal` to `referenceFields`; `similar-references.ts` stays for the desk's duplicate score. All go with 04-08.
- **Desk race tests (04-05)** made their pending references through the removed `POST /v1/seller/editions`; they now type the book through the one form, then put its rows back in review. A copy typed with a pending reference's ISBN while the desk refuses or merges it may now land on a book of its own (201) instead of only 409: never on the refused or merged edition, never a 500.
- **Title or author edited after a tap** drops the hint on the web side too (`fromEditionId` cleared), so the price hint never speaks for another book.
- **An ISBN on the copy's own edition (review P1-1):** an edit correcting the title or author of a copy whose edition carries an ISBN is not « another book » when that edition was made by a shop and holds this copy alone: the edition gives its ISBN up, the copy moves where the rules put it with the ISBN carried, and the emptied edition is deleted. A catalogue edition, or one another copy shares, keeps answering 409 `ISBN_OTHER_BOOK` (fixing a shared sheet waits for the owner's tools, 04-08).
- **Language and genre in the edit view (review P2-3, recommended reading, not asked of the owner):** a work this copy holds alone (made by a shop, no other copy, no catalogue edition) takes the language and genre typed; on a shared work a different value is 409 `BOOK_SHARED`, said under the field (« D'autres boutiques vendent ce livre : il garde celui de sa fiche. »), nothing saved; a blank is still filled. The earlier test asserting the silent ignore now asserts the 409: the behaviour changed on purpose, the guard is stronger, not weaker.
- **Lock order (review P2-1):** a work found by title and author is locked `FOR UPDATE` (the edition trigger takes that lock anyway), so shops adding editions to one work queue instead of deadlocking; a deadlock still possible with an edit's cleanup is a lost race, run once more (`lostARace` includes 40P01/40001/P2034). An edit crossing another edit or the desk keeps answering 409 `REFERENCE_DECIDED`.
- **Deleting a draft (review P2-4)** takes the edition lock first, then cleans up like an edit (`removeIfOrphan`).
- **PATCH always takes the left edition's lock when `book` is sent (review P3-2, kept):** whether the copy moves is only known after resolving, and the lock must come before the copy's (desk order); the cost is one row lock per edit of the book.
- **A published copy without a photo (review P3-3, kept):** a « Neuf » copy published before 04-07 without a photo stays online, and its next save asks for one (`PHOTO_REQUIRED`, documented on the route). The rule is « every public copy has a photo »; the seller adds one or withdraws.
- Language and genre use the design system's `Select` (no native `select`), with « Non précisée / Non précisé ».

## Review findings

Round 1 (fresh subagent, STRICT, verdict fail: 1 P1, 5 P2, 6 P3):

- [x] P1-1 PATCH could not correct the title or author of a copy whose edition has an ISBN (409 against its own edition) → shop-made edition held alone gives its ISBN up; e2e `correcting the author of a copy that has an ISBN…` (red without the fix).
- [x] P2-1 deadlock between `workOf`'s key share and the edition trigger's `FOR UPDATE` → work locked `FOR UPDATE`, deadlocks retried as a lost race; e2e `shops adding new editions of one work at the same instant…` (four 500s without the fix).
- [x] P2-2 the edit view ignored a tapped suggestion → `saveListing` sends the tapped edition; `my-books.test.tsx` (red without the fix).
- [x] P2-3 language and genre edits silently ignored → own work takes them, shared work 409 `BOOK_SHARED` shown under the field; e2e and web tests.
- [x] P2-4 deleting a draft left the shop-made work and edition → lock then `removeIfOrphan`; e2e `deleting a draft deletes…` (red without the fix).
- [x] P2-5 stale OpenAPI descriptions → POST/PATCH/publish/delete rewritten (ISBN_INVALID, ISBN_OTHER_BOOK, BOOK_SHARED, photo for every condition, no EDITION_LOCKED/EDITION_NOT_FOUND), client regenerated.
- [x] P3-1 a pending reference named in the 409 → named only when the shop may see it; e2e (red without the fix).
- [~] P3-2 left-edition lock on every PATCH with `book` → kept, see Decisions (the move is known only after resolving; the lock must precede the copy's).
- [~] P3-3 legacy « Neuf » copy without a photo asked for one at its next edit → kept and documented on the route, see Decisions.
- [x] P3-4 desk merge race: copy count asserted in both branches.
- [x] P3-5 spec author bound updated to 200.
- [~] P3-6 `workOf` spaces: the DTO's `tidy` already trims and collapses spaces of title and author before resolution (and did in 04-04), and `searchTitle` is generated from those stored values; collapsing again in SQL would bypass the index.

Round 2 (fresh subagent, STRICT, blind then round 1 checked: verdict pass, 0 P0/P1/P2, 4 P3; every round 1 finding confirmed fixed or its decline upheld). Fixed without a third full round (the loop converges after a round without P1):

- [x] P3-A an unnamed `ISBN_OTHER_BOOK` (reference the shop may not see) read as a generic failure → said on the ISBN field (`isbnTaken`); `listing-form.test.tsx` (red without the fix).
- [x] P3-B a creation losing its race twice escaped as a 500 → up to three runs (`retriedOnRace`), then 409 `REFERENCE_DECIDED`.
- [x] P3-C `setOwnWork` counted before locking the work → the work is locked `FOR UPDATE` first, the lock `workOf` takes, so a joiner queues behind the count.
- [x] P3-D joining another shop's pending reference filled its blanks → it is joined as it is; e2e `…without naming it` (red without the fix). The joining shop still reads the fields that reference already has in « Mes livres » (its own copy's book): accepted, pending references go with 04-08.

## Test Plan

- TDD: `book-resolution.spec.ts` (each rule, blanks filled, never overwritten, normalisation), e2e criteria 2–11, migration and rollback on the worktree's test database, Vitest for the form (suggestion fill, disclosure, errors), `cdt` at 390 and 1440 px with a seller test account.

## Acceptance Traceability

Book resolution is proven against the database (`binah_normalise`, row locks, the ISBN race), so its rules are e2e tests, not a `book-resolution.spec.ts` with a mocked client.

| # | Criterion | Proof |
|---|---|---|
| 1 | suggestions fill every field | `apps/web/__tests__/listing-form.test.tsx::« Ville cr » shows ten suggestions at most; one tapped fills every field, each still editable`, `::the suggestions are a listbox: arrows, Enter, Escape`; `cdt` (not run, see `## Result`) |
| 2 | unchanged suggestion → that edition, public at once | `apps/api/test/seller-listings.e2e-spec.ts::an unchanged suggestion publishes on its edition at once, public, « En ligne » in « Mes livres »` |
| 3 | new book from title and author | `apps/api/test/seller-listings.e2e-spec.ts::a new book is created and public at once; its page shows no publisher, year, pages, language or genre`; `apps/web/__tests__/book-page.test.tsx::a book with no genre or language (story 04-07)` |
| 4 | same normalised title and author joins | `apps/api/test/seller-listings.e2e-spec.ts::same title and author, typed with other accents, case and spaces, join the work: no second one` |
| 5 | required fields and photo | `apps/api/test/seller-listings.e2e-spec.ts::required fields and one photo for every condition`; `apps/api/test/listing-photos.e2e-spec.ts::every published copy needs a photo, « Neuf » too (story 04-07)` |
| 6 | known ISBN of another book | `apps/api/test/seller-listings.e2e-spec.ts::a known ISBN with another title is 409 ISBN_OTHER_BOOK…`; `apps/web/__tests__/listing-form.test.tsx::an ISBN of another book: said with that book, and « C'est ce livre » fills the fields` |
| 7 | blanks filled, never overwritten | `apps/api/test/seller-listings.e2e-spec.ts::fills blanks only…`; `apps/api/test/my-books.e2e-spec.ts::an edit fills blanks only, and never another shop's copy (404)` |
| 8 | edit moves the copy, orphans deleted | `apps/api/test/my-books.e2e-spec.ts::editing the author moves the copy and deletes the empty work; a reader's shelf still holds it`, `::an edit never deletes a book another copy or the catalogue still holds`, `::correcting the author of a copy that has an ISBN moves it…`, `::a work the copy holds alone takes the language and rayon typed…`, `::deleting a draft deletes the work and edition the shop made for it alone`, `::shops adding new editions of one work at the same instant all succeed…` |
| 9 | quantity default and bounds | `apps/api/test/seller-listings.e2e-spec.ts::price, quantity, defects and reference rules`, `::an unchanged suggestion publishes…` (quantity 1) |
| 10 | access | `apps/api/test/seller-listings.e2e-spec.ts::pending shop, reader and visitor are refused` |
| 11 | migration and nulls | `apps/api/test/search.e2e-spec.ts::a book without genre or language (story 04-07)…`; `apps/api/test/migrations/optional-genre-language.e2e-spec.ts` (up, rollback, up) |
| 12 | boards at both widths | `cdt` at 390 and 1440 px: not run (guard refusal), see `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run `apps/api/prisma/rollbacks/<timestamp>_optional_genre_language.down.sql` (nulls → `ROMANS` / `fr`, NOT NULL and defaults back, migration row deleted). Works and editions created meanwhile stay as ordinary approved references.
