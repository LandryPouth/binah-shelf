# Tasks — Story 04-04

## Status

in-progress

## Pre-Implementation

- [x] Stories 04-01 and 04-02 landed on the epic branch (develop 564fcb8); otherwise stop
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Unit: ISBN, similarity
- [x] Failing e2e: criteria 1–8
- [x] Migration, proposal and pending-edit routes, seller search with own pending, seam rule, 404 of a pending work
- [x] Web proposal in section 01; OpenAPI regenerated

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px

## Human to-do

## Decisions

- **One request: the proposal and its copy** (`POST /v1/seller/editions`, body `work` or `workId`, `edition`, `notADuplicate`, `copy`). Served by `listings` (the only writer of `Listing`), which runs `proposeEdition` of `catalog/public` (the only writer of `Book`/`BookEdition`) inside its own transaction: no reference without the copy it was made for, no copy without its reference. A copy is required (the story is « list my copy at once »); « Garder en brouillon » sends `publish: false`.
- **Statuses** `ReferenceStatus` (`PENDING_REVIEW`, `APPROVED`, `REFUSED`) on `Book` and `BookEdition`, default `APPROVED` (backfill of every existing row, and the seed/fixtures). Only `catalog` writes them; a proposal writes `PENDING_REVIEW` explicitly. CHECK `BookEdition_pending_proposed` holds that a pending edition names its shop and `submittedAt`.
- **Seam**: `PUBLISHED` in `in-stock-copies.ts` now also means « of an approved reference » (`NOT EXISTS` an unapproved edition or work by id, served by the partial indexes `BookEdition_unapproved_idx`, `Book_unapproved_idx`), so every reader fragment (search, suggest, home, shop stock, book page copies, shelf `inStock`) leaves such copies out, and an approval makes them public with no write on the copy. The book page answers 404 for a work not approved and lists only approved editions.
- **Search text**: `binah_book_editions_text` now reads only approved editions, and the trigger also fires on `status`: a pending « autre édition » of an approved work (its ISBN, its publisher) finds nothing for readers until approved. The seller's search finds the caller's own pending edition by ISBN through a direct `isbn` lookup (`UNION ALL`, never an OR across the join).
- **Visibility** (`visibleToShop` / `visibleEditionWhere`): an approved edition of an approved work, or a pending one of the caller's own shop. Used by the seller search, by `POST /v1/seller/listings` (another shop's pending edition id answers 404 `EDITION_NOT_FOUND`) and by the suggestions.
- **ISBN** (`isbn13Of`, the same function in `packages/shared` for the form, `reference-rules.spec.ts` checks they agree): ISBN-10 (X allowed) or ISBN-13, checksum checked, stored as 13 digits; else 400 `ISBN_INVALID`. Held by an edition the seller may see → 409 `ISBN_EXISTS` with it; held by **another shop's pending** edition → the copy attaches to it, answer `{ outcome: 'ISBN_UNDER_REVIEW', edition: null, listing: { id, status, waitingReview } }` (nothing of it); held by a **refused** reference → 409 `ISBN_REFUSED` (not in the spec: the unique index forbids a second edition with it; recorded here; 04-05 may decide to free it).
- **Similar references** (new work only): trigram similarity of the stored normalised title and author (`searchTitle`, `searchAuthor`), score = (2 × title + author) / 3 × 100, similar from 50 (fixed pairs in `similarity-score.spec.ts`; « Ville cruele »/Eza Boto scores 90). Candidates come through the GIN index of `searchText` (`<%`, title or author). Up to 5 shown, only references the seller may see; the best of all references not refused (other shops' pending included) is stored as `duplicateOfEditionId`/`duplicateScore` for the desk, never shown. « Une autre édition » of an approved work skips the similarity step (the seller picked the work among its editions; only the ISBN guards it) and stores no score.
- **Correction** `PATCH /v1/seller/editions/{id}`: row locked `FOR UPDATE` (a desk decision and a correction never cross); 404 / 403 `NOT_YOUR_REFERENCE` / 409 `NOT_PENDING`; the work's fields only while the work itself waits (else 409 `NOT_PENDING`); a title change regenerates the slug; an ISBN held by another shop's pending edition → 409 `ISBN_UNDER_REVIEW`.
- **Races**: two proposals with the same ISBN or slug at once fail on the unique index (P2002); the transaction runs once more and then sees the other's row.
- **Slug**: `slugify`/`freeSlug` moved from `shops/slug.ts` to `common/slug.ts` (shops re-exports it): one implementation, since `catalog` may not import `shops` internals.
- **Text**: title and author 1–200 characters (no CHECK on `Book.title`/`author`, which carry none since epic 06; bounded at the boundary through the shared `CharLength`), no control/format character, stored and answered as text.
- **Web**: « Pas dans le catalogue ? Créer la fiche du livre (vérifiée par Binah Shelf sous 24 h) » under the search, « Une autre édition de ce livre » under a picked approved edition; the proposal opens in place in section 01 on both widths (no overlay); title, author, language (chips Français/Anglais — the API accepts any ISO 639-1), rayon, ISBN visible; publisher, year, format, pages, summary open on tap. Suggestions are listed inline with « C'est celui-ci » each and one « Ce n'est pas celui-ci » (resends with the same button's choice), and are scrolled into view. The shop's own pending references show « En attente de vérification » in the search and the selection; a waiting copy's toast has no « Voir sa page » (the page exists once approved). No scan button.

## Result

- API: migration `20261204110000_reference_moderation` (+ rollback), `catalog/{isbn,similar-references,edition-proposals,edition-proposal.dto}.ts`, seam and book page rules, seller search visibility, `listings/seller-editions.controller.ts` (GET, POST, PATCH), `seller-listings.service.ts` (`propose`, `correctEdition`, shared `writeCopy`), DTOs (`ListingCopyDto`, `ProposeEditionDto`, `EditionProposalDto`, `waitingReview` on `SellerListingDto`, `workId`/`status` on `SellerEditionDto`). OpenAPI and client regenerated.
- Web: `components/seller/edition-proposal.tsx`, `edition-picker.tsx`, `lib/edition-proposals.ts`, the form's proposal path in `listing-form.tsx`, `editionProposal` messages (and `search.filters.rayonNames`) sent to the form's segment.
- Tests: `isbn.spec.ts`, `similarity-score.spec.ts`, `reference-rules.spec.ts`, `test/edition-proposals.e2e-spec.ts` (11 cases, criteria 1–8 plus duplicates across shops, « autre édition », hostile input), `apps/web/__tests__/edition-proposal.test.tsx` (9 cases). `seller-listings.e2e-spec.ts` now expects the two new fields of `SellerEditionDto`; `listing-form.test.tsx` no longer expects « Pas dans le catalogue ? » to be absent (it was the 04-04 placeholder); the p95 test passes a shop id to `SellerEditionsService.find`.
- Red → green: ISBN-10 checksum broken (`% 11 >= 0`) → « refuses a wrong checksum » red, restored green. Seam rule removed (`PUBLISHED` without `APPROVED_REFERENCE`) → 4 e2e red (criteria 1, 4, 6, 8); visibility of pending to every shop + no owner/pending check on PATCH + no `SIMILAR_EXISTS` → 5 e2e red (criteria 4, 5, 6, 7, duplicates); restored, 11/11 green. Web: `notADuplicate` never sent → « Ce n'est pas celui-ci » test red, restored green.
- Search p95 (CI mode, 20 000 books, ms): `{"fiveLettersOrMore":25,"oneOrTwoLetters":42,"sixWords":33,"threeOrFourLetters":23,"suggestTwoLetters":44,"suggestSixWords":42,"filteredBroad":41,"rayonAlone":57,"rayonNewest":53,"cityPriceDesc":73,"sellerEditionsTwoLetters":29,"sellerEditionsWords":18}` — all under 100 (04-02: cityPriceDesc 72–80).
- Rollback tested on `binah_e0404`: the down script ran in one transaction, then `prisma migrate deploy` applied the migration again; `prisma migrate diff` database → schema empty.
- Browser (`cdt`, `e0404.localhost:3194`, API 4194; dev seller `e0404-libraire@example.com` owning the seed shop `page-237` in `binah_e0404` only; dev DB seeded). 390: « Pas dans le catalogue ? Créer la fiche du livre (vérifiée par Binah Shelf sous 24 h) » under the search, no scan button; the proposal opens in place (Nouvelle fiche, Titre, Auteur, Langue, Rayon chips, ISBN with its hint, details on tap); « Sous l'orage », Seydou Badian, Romans, « Bon état », 2 500 F → toast « « Sous l'orage » attend la vérification de sa fiche : en attente de vérification… »; the seller's search « orage » lists it with « En attente de vérification »; reader `GET /v1/search?q=orage` → 0. 1440: « Ville cruele », Eza Boto → both « Ville cruelle » editions suggested inline (scrolled into view) with « C'est celui-ci » and « Ce n'est pas celui-ci »; the latter → created, `duplicateScore` 90 against « Ville cruelle ». 390 again: proposing « Sous l orage » suggests the shop's own pending one (badge shown); « C'est celui-ci » selects it, « Publier » → toast « … est en attente de vérification… ». Console: only a hydration mismatch from the Dashlane extension (`data-dashlane-rid`) on the home search form. Under cdt at 390 the first tap on a rayon chip right after the proposal opened did not register twice (the chip scrolled under the fixed seller bar); the second did — a harness artifact, recorded. Servers ran inside one `heavy bash` and were stopped; `pgrep -af "next dev|dist/main.js"` empty afterwards.

### Rollback Notes

- Revert the merge, then on each database run `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261204110000_reference_moderation.down.sql`. Not lossless: copies of references not approved (and their shelf rows), those editions and their works left with none are deleted first — approve the ones to keep before running it. It restores the search-text function and trigger of `20261202130000_book_editions` and deletes the migration's `_prisma_migrations` row.
- Without running the down script, a reverted app still hides nothing extra: the statuses stay in the database and only reads change (pending references would become public through the old seam) — so run the script, or approve/delete pending references, before reverting the seam rule.
- `shops/slug.ts` re-exports `common/slug.ts`: reverting is a file move.
