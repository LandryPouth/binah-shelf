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
- Resolution order ISBN → unchanged suggestion → same normalised title and author → new. Reason: deterministic, never merges different books, needs no human. A duplicate stays two cards, which the owner accepts.
- Fill blanks only on shared rows. Reason: nobody reviews, so no shop may change what another shop's buyers read.
- `rayon` and `language` become nullable, not defaulted. Reason: vault rule *ui-no-fake-data*: an unknown genre must not show « Romans ».
- The price hint is computed per work, not per edition. Reason: free-typed editions would leave each edition with a single shop.
- « Format » (broché, poche, relié) is not asked: it is not on the owner's list. Existing values stay and still show.
- `proposedByStoreId` is kept and written for every work or edition a shop creates (provenance for epic 10). It is never shown and never a gate.

## Test Plan

- TDD: `book-resolution.spec.ts` (each rule, blanks filled, never overwritten, normalisation), e2e criteria 2–11, migration and rollback on the worktree's test database, Vitest for the form (suggestion fill, disclosure, errors), `cdt` at 390 and 1440 px with a seller test account.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | suggestions fill every field | `apps/web/__tests__/listing-form.test.tsx::a tapped suggestion fills the fields`; `cdt` |
| 2 | unchanged suggestion → that edition, public at once | `apps/api/test/seller-listings.e2e-spec.ts::an unchanged suggestion publishes on its edition at once` |
| 3 | new book from title and author | `apps/api/test/seller-listings.e2e-spec.ts::a new book is created and public at once` |
| 4 | same normalised title and author joins | `apps/api/src/catalog/book-resolution.spec.ts::same title and author join the work`; e2e |
| 5 | required fields and photo | `apps/api/test/seller-listings.e2e-spec.ts::required fields and one photo for every condition` |
| 6 | known ISBN of another book | `apps/api/test/seller-listings.e2e-spec.ts::a known ISBN with another title is 409` |
| 7 | blanks filled, never overwritten | `apps/api/src/catalog/book-resolution.spec.ts::fills blanks only`; e2e |
| 8 | edit moves the copy, orphans deleted | `apps/api/test/my-books.e2e-spec.ts::editing the author moves the copy and deletes the empty work` |
| 9 | quantity default and bounds | `apps/api/test/seller-listings.e2e-spec.ts::quantity defaults to 1` |
| 10 | access | `apps/api/test/seller-listings.e2e-spec.ts::routes answer 401 and 403`; `roles-coverage.spec.ts` |
| 11 | migration and nulls | `apps/api/test/search.e2e-spec.ts::a book without genre or language is in no facet value`; rollback run recorded in `## Result` |
| 12 | boards at both widths | `cdt` at 390 and 1440 px, described in `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run `apps/api/prisma/rollbacks/<timestamp>_optional_genre_language.down.sql` (nulls → `ROMANS` / `fr`, NOT NULL and defaults back, migration row deleted). Works and editions created meanwhile stay as ordinary approved references.
