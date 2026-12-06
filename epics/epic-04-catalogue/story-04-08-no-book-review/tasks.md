# Tasks — Story 04-08

## Status

planned

## Pre-Implementation

- [x] Story 04-07 merged on `develop`, `develop` merged into the story branch; otherwise stop
- [x] `pg_dump` of the worktree's dev database before migrating (kept outside the repo)
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing migration test (before-state: pending, refused with and without copy, refused ISBNs)
- [x] Migration and rollback script; schema; seed
- [x] Remove the desk's book-sheet API, the statuses from the seam, seller search, listing status and DTOs; dependency-cruiser rule
- [x] Remove the desk's « Fiches livres » UI and « Mes livres » pending and refused states; OpenAPI regenerated
- [x] Docs: roadmap row 04, design README row 04, boards Admin-guichet* (repo and online canvas), epic 04 Boundaries

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] Rollback down then `prisma migrate deploy` on the test database
- [x] `cdt` at 390 px and 1440 px: the desk as admin, « Mes livres » as seller

## Human to-do

- [ ] (before: deploy) Take a `pg_dump` of the database just before `prisma migrate deploy` applies `20261206110000_no_reference_moderation`: it deletes refused book sheets without copies and drops the refusal reasons, which its rollback cannot bring back.

## Test Exemption

- Deleted with the feature they tested (the desk's review of book sheets, which this story removes): `apps/api/test/book-reference-review.e2e-spec.ts` (approve, correct, merge, refuse and their races), `apps/api/src/catalog/similarity-score.spec.ts` (the desk's duplicate score), `apps/web/__tests__/admin-catalog.test.tsx` (the desk's « Fiches livres » rows and detail). In `apps/api/test/my-books.e2e-spec.ts` the cases racing a desk decision go too; in `my-books.test.tsx`, `admin-desk.test.tsx`, `client-messages.test.ts` and `listing-status.spec.ts` the assertions on « En attente », « Fiche refusée », the « Fiches livres » chip and the admin's `referenceFields` messages are replaced by assertions that they are gone. What stays is guarded by the new tests: the migration test (6 cases), the 404 on the desk's routes, « another shop's new book is a suggestion », and the four-status `listing-status.spec.ts`.

## Result

Book sheets are no longer reviewed. Migration `20261206110000_no_reference_moderation` (one explicit `BEGIN`/`COMMIT`: Prisma sends a migration file without a transaction) first redefines the search text to count every edition, then: pending works and editions become ordinary (their status goes with the column); refused editions with no copy are deleted, and the works they leave empty (or refused works left with none) too; refused editions with copies stay, with no ISBN (their `refusedIsbn` is not given back: review decision of 06/12/2026); then every moderation column, index, CHECK, foreign key, the `User`/`BookEdition` relations and the enum `ReferenceStatus` go; `proposedByStoreId` stays. `editionsText` is recomputed where it can change (works with an edition carrying a publisher or an ISBN, rows whose text differs). `AuditEntry` lines are untouched.

API: the desk's book-sheet controller, service, DTOs and mail, `desk-references`, `edition-review`, `similar-references` (+ its spec), `edition-search.module`, `listing-moves`, the desk's correction DTO `EditionPatchDto`, and the desk-only exports of `catalog/public` and `listings/public` are gone. `in-stock-copies.ts` loses `APPROVED_REFERENCE`: a copy is public when published, in stock and in an approved shop (one place). `visibleToShop` / `visibleEditionWhere` are gone: the sellers' search, `resolveBook`, `editionOfWork` and the price hint see every reference; a 409 `ISBN_OTHER_BOOK` always names the book now. `listing-status.ts` keeps DRAFT, ONLINE, SOLD_OUT, WITHDRAWN; only a never-published draft is deletable. `waitingReview`, `refusalReason`, `edition.status`, `SellerEditionDto.status` leave the DTOs; `REFERENCE_REFUSED` is gone; the book page reads every edition. `.dependency-cruiser.cjs`: `catalog-public-only` is for `listings` only, new rule `admin-no-catalog-listings`. OpenAPI and client regenerated.

Web: the desk's « Fiches livres » chip, rows, detail, merge picker, its brief clause, its errors and messages, the « Catalogue » menu entry, `lib/admin-references.ts`, the now dead `reference-fields.tsx` / `lib/edition-proposals.ts` and `referenceFields` messages (the admin page no longer ships `book`, `search`, `referenceFields` messages). « Mes livres »: the « En attente » and « Fiches refusées » chips, the two states, `refused-row-actions.tsx`, the refusal note, « Supprimer ce livre » and their messages.

Docs: `docs/roadmap.md` row 04, `docs/design/README.md` row 04, `docs/architecture.md` (boundary line), epic 04 `## Boundaries`, board `Admin-guichet.dc.html` (brief clause, chip and the three « Fiche livre » rows removed; `Admin-guichet-mobile` imports it). The online canvas is left to the coordinator. The seed had no status or sample to remove.

Validation (targeted, direct, then `heavy ai-flow verify`):
- `test/migrations/no-reference-moderation.e2e-spec.ts` 6/6 (before-state: two pending works, refused editions with and without copy, refused ISBNs, a pending work with a refused edition, an approved work whose only edition is refused; after-state read through the readers' own fragments `bookOffers`, `inStockCopies`, `inStockCopyDetails`, schema, rollback, re-apply).
- API e2e `my-books`, `seller-listings`, `shop-review` (unchanged file, criterion 8), `books`, `listing-photos`, `shelf`, `conventions`: 7 files, 115/115. Unit `listing-status.spec`, `roles-coverage.spec`: 38/38. API typecheck clean, oxlint no new warning, `lint:deps` no violation.
- Web: typecheck clean, oxlint clean, Vitest 42 files 578/578 (`my-books`, `admin-desk`, `client-messages`, `listing-form` updated).
- Red→green on the migration (each step broken, test red, restored, green): refused ISBNs given back → both « with no ISBN » tests red; `PUBLISHED` widened to every non-draft copy → « published copy is public » and the withdrawn-copy test red (the withdrawn copy shows in `bookOffers`); refused editions without copy kept → « deleted with its empty work » and the pending-work edge case red; `editionsText` not recomputed → « published copy is public » red (search finds nothing by its ISBN).
- Review fixes (06/12/2026, independent review, no P1): P2-1 refused ISBNs no longer given back (migration, rollback note, tests, spec step 2 and criteria 3–4); P2-2 criterion 1 proven through the public fragments; P3-1 and P3-4 in Decisions, `reference-text.ts`; P3-2 rollback note; P3-3 new e2e « a shop moving its copy off a book while another shop joins that book at the same instant: never a 500 » (6 rounds, one mover and three joiners; green, but it did not turn red when I removed the edition locks and the 409 mapping, so it guards the outcome, not the interleaving itself: the window was not hit on this machine); P3-5 the `editionsText` update narrowed, its test still red when the update is skipped (`AND false` → « published copy is public » red).
- Criterion 9 on the test database `binah_e0408_test`: `psql -1 -f prisma/rollbacks/20261206110000_no_reference_moderation.down.sql` succeeded, every `Book` (28) and `BookEdition` (29) read `APPROVED`, the migration row was gone; `prisma migrate deploy` then applied it again and the status columns were gone.
- Browser (`cdt`, servers started and stopped in one `heavy` command, ports 3198/4198 free after): `/admin` at 1440 px shows the bar « À traiter », « Boutiques » (no « Catalogue »), the brief « Aujourd’hui : 1 boutique attend sa vérification. », chips « Tout · 1 », « Boutiques · 1 » and the shop row; at 390 px the same chips and row; `?kind=books` reads as « Tout »; no console error. `GET /v1/admin/book-references` as the admin: 404 (API log). « Mes livres » at 1440 and 390 px: chips « Tout · 4 », « Occasion · 4 », « Brouillons · 1 », « Retirés · 1 »; rows « En ligne », « Retiré », « En ligne » (a book the shop itself created), « Brouillon »; `?filtre=en-attente` falls back to « Tout »; that shop-created book is in `/search` (« 1 exemplaire · 1 boutique »). No console error.

### Rollback Notes

- Revert the story's merge, then run `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261206110000_no_reference_moderation.down.sql`: the enum, columns, indexes, CHECKs and foreign keys of 04-04/04-05 come back with every row `APPROVED`, the search text is again from approved editions (all of them), and the `_prisma_migrations` row is deleted. Proven by the migration test and on the test database.
- Lossy: pending states, refusal reasons, reviewers, duplicate hints and the refused rows the migration deleted do not come back (the `AuditEntry` lines still name the decisions). Restore from the `pg_dump` taken before the migration if ever needed (Human to-do).
- Deploy the code and the migration together, with no rolling overlap: code from before 04-08 answers 500 once `ReferenceStatus` and the status columns are gone. Run `prisma migrate deploy` as the new code starts (the usual release step), never ahead of it.
- No config or feature flag.
