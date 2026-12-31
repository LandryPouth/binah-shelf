# Tasks — Story 12-04

## Status: done

## Pre-Implementation

- [x] Story 12-01 landed on `develop`, `## Boundaries` approved with a name, owner decision of 2026-12-11 recorded (on read, once per text and language); otherwise stop
- [x] ctx7: `deepl-node` current major, NestJS `ConfigurableModuleBuilder`
- [x] Scout: book page offer row, `catalog/book-page.ts`, `listings` writes, `common/phone-messages` adapter selection

## Implementation

- [x] Tests: core (key, short-circuits, localize), contract suite on the fake, book page e2e, React toggle — written alongside the code, not each seen red first (plan.md Decisions)
- [x] `packages/translation` core, `./server`, `./react`; dependency-cruiser rules
- [x] Migration `TranslationMemory`, `Listing.descriptionLang`; `listings` writes the source language
- [x] `apps/api/src/translation` host module, Prisma store, environment-chosen provider; `translation/public`
- [x] `catalog` book page returns `Localized` descriptions; OpenAPI regenerated
- [x] Offer row and drawer (`offer-row.tsx`, the book page's copy details) with `TranslatedText`; `translation` namespace fr/en

## Validation

- [x] Targeted commands green via `binah-heavy` (owner rule of 12/12: no full suite and no `ai-flow verify` before the review)
- [x] `cdt` at 390 px and 1440 px on `/en/books/petit-pays` with `TRANSLATION_PROVIDER=fake`: « Machine translated · Show original », text `lang="en"`, toggle 44 px on a phone (18.75 px on desktop), original with `lang="fr"` and « Show translation », back again; `/fr` shows the original with no label; no console error. The dev DB copy used for the check was given a description, then put back

## Human to-do

- [x] (before: deploy) Create a DeepL API Free key for Binah Shelf and set `DEEPL_API_KEY` in the local `apps/api/.env` — done by the owner (2026-12-11); never written in a file of the repo. Development and the pilot use it once 12-05 has shipped; tests keep the fake
- [ ] (before: deploy) Set `DEEPL_API_KEY` on the API's host
- [ ] (before: deploy) Run `prisma migrate deploy` on production for `20261212200000_translation_memory` (adds `TranslationMemory` and the nullable `Listing.descriptionLang`)
- [x] (before: merge) Land 12-04 before another story adds a Prisma migration, and let no other worktree `prisma migrate reset` the shared dev database or `binah2_test` meanwhile: both already carry `20261212200000_translation_memory` (see Rollback Notes) — obsolete (30/12/2026) : 12-04 est faite et sa migration `20261212200000_translation_memory` est dans `develop`.
- [ ] (before: later) Before any private content is translated: a DeepL API Pro key with a signed DPA, DeepL named as processor in the privacy policy, and « seule la version du libraire fait foi » in the terms

## Result

Owner rule of 12/12: no `ai-flow verify` and no full suite before the review; targeted runs only.

- Package `@binah/translation` (core, `./server` NestJS module + DeepL adapter + fake, `./react` `TranslatedText`), built to `dist/`; dependency-cruiser rules `translation-*`.
- API: `TranslationMemory` table and `Listing.descriptionLang` (migration `20261212200000_translation_memory`, CHECKs on key, languages, billed characters, description/language pairing); `apps/api/src/translation` host (Prisma store, provider chosen by environment, fake refused in production); the book page returns `description: Localized | null` in the `Accept-Language` locale; listings record `descriptionLang` on create and on a description edit. OpenAPI and client regenerated.
- Web: `components/catalog/shop-words.tsx` (shadcn `Button variant="bare"` toggle, 44 px on a phone) in the offer row and its drawer; the book page fetches in its locale; `translation` namespace fr/en, sent to every page (`root`).
- Tests run (targeted):
  - `packages/translation`: `pnpm exec vitest run` — 44 passed;
  - `apps/api`: `vitest run src/translation` — 9 passed;
  - `apps/api` e2e: `test/translation/book-page-translation.e2e-spec.ts` + `test/books.e2e-spec.ts` — 27 passed (binah2_test);
  - `apps/api` e2e: `test/seller-listings.e2e-spec.ts` + `test/my-books.e2e-spec.ts` — the first run caught a bug (clearing a description kept its language, refused by the CHECK); fixed, then `my-books` + translation e2e: 32 passed;
  - `apps/web`: `book-page`, `books-client`, `client-messages`, `seo-metadata` — 68 passed.
- Typecheck `apps/api`, `apps/web`, `packages/translation`; lint api, web, translation (no new warning in touched files); `pnpm lint:deps` clean.
- Two expectations updated for the new contract, not weakened: `client-messages.test.ts` (the `root` zone now lists `translation`) and `book-page.test.tsx` (the fetch carries the page's locale).
- Remaining risks: a French page may send legacy (null-language) descriptions to the provider once each; the dev and `binah2_test` databases now carry this migration ahead of `develop`.

- Review round 1 (PASS, 0 P1): 3 P2 and 5 P3 fixed (description language kept on a resave, DeepL calls of 50 at most, DeepL opt-in outside production, `lastUsedAt` once a day, `Vary: Accept-Language`, fake in `src/testing`, toggle without `aria-pressed`, migration note); 1 P3 deferred to 12-05 by the spec. The closure verify then caught a missing rollback script and a production-mode e2e booting with the fake: both fixed.
- Closure verify green (typecheck, test, lint, lint:deps): `.coding-flow/runs/2026-12-12T19-46-14-757Z-verify.json`.

### Rollback Notes

- Revert the merge commit, then run `prisma/rollbacks/20261212200000_translation_memory.down.sql` (runbook in its header): it drops `TranslationMemory` and `Listing.descriptionLang` (no other table reads them) and forgets the migration. Nothing reaches DeepL without a key, and outside production without `TRANSLATION_PROVIDER=deepl`.
- Shared local databases (review round 1): migration `20261212200000_translation_memory` is already applied to the shared dev database and to `binah2_test`, ahead of `develop`. Until 12-04 lands, no other worktree runs `prisma migrate reset` on them (it would drop the table and its column under this story), and 12-04 lands before another story adds a migration, so the migration history stays in order.
