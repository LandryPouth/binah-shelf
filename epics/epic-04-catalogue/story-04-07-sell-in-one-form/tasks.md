# Tasks — Story 04-07

## Status

done

## Pre-Implementation

- [x] Story 04-06 on `develop` (it is, c6d74f8); `develop` merged into the story branch
- [x] Scout: every reader of `rayon` and `language` (`plan.md`)
- [x] Boards Vendeur-ajout and Vendeur-ajout-mobile rewritten (repo and online canvas), shown to the owner in Chrome
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Migration nullable `rayon` / `language` + rollback script; null-safe readers (facets, filters, book page tags, same-rayon rail)
- [x] Failing tests: e2e criteria 2–11 (book resolution through the database, no unit spec: see plan Decisions)
- [x] `catalog/book-resolution.ts` through `catalog/public`; `POST` and `PATCH /v1/seller/listings` with `book`; orphan cleanup; photo and description rules; price hint per work
- [x] Remove the proposal flow (API routes, DTOs, web component, lib, `editionProposal` messages, their tests via `trash`)
- [x] Web: `book-fields.tsx` with suggestions and the optional disclosure, in the form and the edit view; OpenAPI regenerated (`pnpm run generate:api`)

## Validation

- [x] Commands of `plan.md` green, via `heavy` (`ai-flow verify`)
- [x] STRICT review: round 1 fail (1 P1, 5 P2, 6 P3) all fixed or declined with reason; round 2 pass (4 P3, fixed)
- [x] Migration up, rollback down, up again on the worktree's test database
- [x] `cdt` at 390 px and 1440 px with a seller test account (see Result)

## Human to-do

## Test Exemption

- `apps/api/test/edition-proposals.e2e-spec.ts` and `apps/web/__tests__/edition-proposal.test.tsx` are deleted with the proposal flow they tested (`POST/PATCH /v1/seller/editions`, « Pas dans le catalogue ? »), which this story removes. What replaces them is covered by the new « one form » tests in `seller-listings.e2e-spec.ts`, `my-books.e2e-spec.ts` and `listing-form.test.tsx`.

- `ai-flow verify` also counts fewer assertions in three rewritten files. None is a weakened guard:
  - `apps/api/test/book-reference-review.e2e-spec.ts`: the desk tests made their pending references through the removed `POST /v1/seller/editions`; they now type the book through the one form (11 `expect` lines out, 11 in). The race outcomes widen from « 409 only » to « 409 or a copy on a living edition, never the decided one, never a 500 », with the copy count asserted in both branches (Decisions; review P3-4).
  - `apps/api/test/listing-photos.e2e-spec.ts`: « Neuf » published without a photo used to be allowed; it is now refused (`PHOTO_REQUIRED`, owner's rule « 1 photo for every condition »), so that case became a draft plus the 400 test `every published copy needs a photo, « Neuf » too`.
  - `apps/web/__tests__/client-messages.test.ts`: the `editionProposal` namespace became `referenceFields` (the same equality assertions, renamed).

## Result

The seller adds a book in one form. Section 01 « Le livre »: title with up to ten suggestions (a combobox listbox), author, and « Plus de détails (facultatif) » (publisher, year, ISBN, language, genre, pages). `POST /v1/seller/listings` takes `book` (+ `fromEditionId` as a hint) and finds or creates the work and edition in the copy's transaction, by known ISBN (409 `ISBN_OTHER_BOOK` on another title), then the untouched suggestion, then the same normalised title and author; created rows are `APPROVED`, public at once. Shared rows get blanks filled only. `PATCH` takes the same `book` in every status; a copy that moves leaves its shop-created edition and work deleted when empty. One photo is required to publish for every condition; the description is optional for every condition; quantity defaults to 1. `Book.rayon` / `Book.language` are nullable (migration `20261206100700_optional_genre_language`); facets, filters, book page tags, trail, rail and the desk read nulls. The price hint counts every edition of the work. The proposal flow (routes, DTOs, service, web component, messages) is gone; the desk keeps its reference fields until 04-08.

Validation run so far (targeted, direct):
- API e2e: `seller-listings` 16/16, `my-books` 19/19, `book-reference-review` 24/24, `listing-photos` 17/17, `search` (new null-facet test), `migrations/optional-genre-language` 1/1 (null insert, `Book_language_iso` still holds, rollback fills ROMANS/fr and restores NOT NULL and defaults, migration re-applies).
- Web Vitest: `listing-form` 16/16, `listing-photos` 17/17, `my-books` 18/18, `client-messages`, `admin-desk`, `book-page` (+ the null genre/language test).
- `pnpm run lint` custom checks (project name, tokens, messages, api-check « up to date »), oxlint clean on the changed files, `pnpm run lint:deps` no violation.
- Red→green (behaviour broken, test red, restored, green): fill-blanks overwriting → « fills blanks only » red; no 409 throw → « a known ISBN with another title » red; `removeIfOrphan` as a no-op → « editing the author… deletes the empty work » red; « Neuf » publishing without photo → « every published copy needs a photo » red; facet without `language IS NOT NULL` → search null-facet test red (`"null": 1`); book page and copy details at their base versions → web null genre test red (`MISSING_MESSAGE rayonNames.null`).

Review fixes (round 1 then round 2, see `plan.md` `## Review findings`): an edit correcting the title or author of a copy with an ISBN works when the copy alone holds its shop-made edition (the ISBN moves with it); `workOf` locks the work `FOR UPDATE` and creations retry deadlocks (up to three runs, then 409); the edit view sends a tapped suggestion as the hint; language and genre are taken by a work the copy holds alone, and refused with 409 `BOOK_SHARED` (said under the field) on a shared one; deleting a draft cleans up its shop-made work and edition; a reference the shop may not see is never named in the 409 (said on the ISBN field) nor filled by another shop; OpenAPI descriptions rewritten and the client regenerated. Each guard proven red→green (mutations M5–M12): `my-books` e2e 24/24 with the new cases, web `my-books` 19/19, `listing-form` 16/16.

Browser check (criterion 12), done by the orchestrator on 06/12 with the user starting the servers: at 1440 px, « ville cru » shows 2 suggestions; tapping « Ville cruelle » (Présence Africaine · 1971) fills author, publisher, year, language and genre and opens « Plus de détails »; 2 500 F, « Bon état » and one photo publish, and « Mes livres » shows it « En ligne ». At 390 px, a new title « Carnets du Wouri » (« Aucun livre connu : continuez à taper. »), sent empty, names author, price, condition and photo; filled, it publishes « Neuf » with the toast « Voir sa page », and its book page shows no publisher, year or genre row. The sections follow the boards Vendeur-ajout and Vendeur-ajout-mobile. The first 390 px publish answered 500 (P2011) only because the dev database lacked migration 20261206100700; after `prisma migrate deploy` it passed.

Remaining risks: two shops creating the same new book at once make two works (accepted, edge case of the spec); a catalogue (non-shop) edition left empty after an edit stays as a suggestion (Decision); copies of pending references typed by ISBN while the desk decides may land on a new book (Decision).

- **Merge of develop** (04-09 book page with every offer, 04-11), 06/12/2026: conflicts in the book page (API DTO, service, page, details), its tests and `DOGFOODING.md`. 04-07's null genre/language carried onto the new page (no tag, no rayon in the trail, no « Du même rayon »; test rewritten on the new fixture); `listing-photos`, `seller-listings`, `my-books` e2e now read `offers` instead of the removed `listing`. Client regenerated (no change). Targeted: book-page 29/29, three API e2e files 57/57; `heavy ai-flow verify` passed with warnings, 4 commands ok, `Coverage: evidence`; the weakened-test list is the one explained above.

### Rollback Notes

- Revert the story's merge.
- Run `apps/api/prisma/rollbacks/20261206100700_optional_genre_language.down.sql` on the database: nulls become `ROMANS` / `fr`, defaults and NOT NULL come back, the `_prisma_migrations` row is deleted (proven on the test database by `test/migrations/optional-genre-language.e2e-spec.ts`).
- Works and editions shops created meanwhile stay as ordinary `APPROVED` references with `proposedByStoreId`; no data cleanup is needed for the old code to read them.
- No config or feature flag.
