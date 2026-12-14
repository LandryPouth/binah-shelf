# Tasks — Story 15-03

## Status: done

## Pre-Implementation

- [x] Epic 12 landed on `develop`; if 15-01 has landed, merge `develop` first (shared `search.service.ts`, `book-card.tsx`, `book-fields.tsx`, the lookup moved to 15-05)
- [x] Read `spec.md`, `plan.md`, the epic index (owner decisions 1 and 6)

## Implementation

- [x] Migration `book_title_alias` (aliases, claims, tombstone) with rollback and its test
- [x] Alias service: create with checks, claims, title-and-author match, withdrawal cleanup (red tests first)
- [x] Search and suggest: alias match, weights by source, locale rank (red tests first)
- [x] Seller field and suggestions in the listing form and « Mes livres »
- [x] `matchedAlias` on cards, the book page line, link and admin « Retirer ce titre », JSON-LD `alternateName`
- [x] Messages fr/en, language names

## Validation

- [ ] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

- None for this story. The migration `book_title_alias` lands on the dev database with the PR's merge, through the usual `prisma migrate deploy`.

## Result

- API: `BookTitleAlias` (aliases, claims by shop, tombstone) with rollback; the seller's `otherTitle` on create and edit (published at once, 14-02 guard, refused when it is the book's own title); the title-and-author match linking two books both ways; suggestions by edition; withdrawal releases a lone shop's title; the admin's `DELETE /v1/admin/title-aliases/:id` (journaled, tombstoned both ways).
- Search: aliases matched in SQL with their weight (full: typo allowed; one shop: as typed, ranked after own titles), the page's language at an equal match (`lang` on `/v1/search` and `/v1/search/suggest`, in the cursor scope); `matchedAlias` on cards.
- Web: the field « Ce livre existe aussi en … sous le titre… » with suggestions, in the form and « Mes livres »; the card line « Paru en anglais sous le titre … »; the live search row; the book page's list with links and « Retirer ce titre » for the admin; JSON-LD `alternateName` and `workTranslation`.
- Browser check (13/12, `binah-heavy binah-serve` on `binah6_test`, cdt): /fr/search?q=houseboy at 1440 and 390 px shows « Une vie de boy » then « Paru en anglais sous le titre *Houseboy* »; /en/search « Published in English as The Old Man and the Medal »; the live search on /fr lists « *The Old Man and the Medal* (anglais) » under the French title, and nothing for a match on the book's own title; the book page lists the title, and JSON-LD carries `alternateName`; the admin's « Retirer ce titre » asks first (AlertDialog), then the toast « Titre retiré. ». The tombstone is set, `TITLE_ALIAS_REMOVED` journaled, and the search no longer finds it. At 390 px the form shows « Ce livre existe aussi en anglais sous le titre… » once the edition is picked, and a tap on the suggestion fills the field. No console error. Two bugs found and fixed: /search's and a shop's « Le rayon »'s message groups lacked `titleAlias` (MISSING_MESSAGE, now in `CLIENT_NAMESPACES.search` and `.stores` with a test); the card line was cut to « Hou… » (now two lines). The check rows (two titles, a seller, an admin, a shop) were removed afterwards.
- Tests: `apps/api/test/title-aliases.e2e-spec.ts`, `apps/web/__tests__/title-aliases.test.tsx`, `apps/web/__tests__/book-page.test.tsx` (other titles).
- Review round 3: the story migration gained `BookTitleAliasVoucher`; on the private `binah6_test` its statements were run and the `_prisma_migrations` checksum of `20261213100000_book_title_alias` set to the file's sha256 (dropping the database was refused by the hook). Any other test database that applied the earlier file needs the same, or a fresh `migrate deploy`.
- Review round 4 (PASS, 0 P1): `linkedSlug` and the JSON-LD `workTranslation` only for a link that holds; the admin's removal also tombstones a reverse title kept linked to a third book; the filter preview asks in the page's language; the suggest cache (30 s) and one shop's title-and-author link (spec's trust model, known risk) recorded in Decisions. Verify green on `binah6_test` (`.coding-flow/runs/2026-12-13T16-03-22-217Z-verify.json`).
