# Tasks — Story 15-13

## Status: done

After 15-11 is merged. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`.

## Pre-Implementation

- [x] Read `spec.md`, `plan.md`, 15-11's « Locks », `src/catalog/book-resolution.ts` in full

## Implementation

- [x] **1. Looking the book up and the table** (`src/catalog/book-resolution.ts`: `printingOf`, `bySuggestion`)
  - Tests: `test/seller-listings.e2e-spec.ts`: each line of the table, criteria 1 and 2, a suggestion tapped then changed of language, an ISBN of another language; split « fills blanks only… » as the plan says
- [x] **2. The language corrected** (`printingOf` with `leaving`, `setOwnWork`'s comment)
  - Tests: `test/my-books.e2e-spec.ts`: criteria 3 and 5; the two tests named in the plan; a held copy (409); title and language together; no language to French
- [x] **3. The emptied printing** (`removeIfOrphan`)
  - Tests: `test/my-books.e2e-spec.ts`: criterion 4 by an edit and by a deletion; a request linked to the emptied printing keeps its link; the catalogue's printing stays; the deletion tests of today unchanged
- [x] **4. Crossings**
  - Tests: `test/works.e2e-spec.ts`: criterion 6, then 15-11's rounds with a language correction added
- [x] **5. « Fiche à corriger »** (`src/catalog/isbn-facts/isbn-facts.service.ts`, `correct`)
  - Tests: `test/isbn-facts.e2e-spec.ts`: criterion 7, a twin with no language
- [x] **6. The choice on the page** (`apps/web/lib/books.ts`, `lib/search.ts`, `lib/seo.ts`, `app/[locale]/(reader)/books/[slug]/language-choice.tsx`, `page.tsx`, `messages/{fr,en}.json`)
  - Tests: `__tests__/book-page.test.tsx`, `books-client.test.ts`, `search-listings.test.tsx`, `json-ld.test.tsx`
  - Cases: `?language=` unknown, repeated, or empty here; `unknown`; with `?listing=` of the other language; « 1 exemplaire »; the phone's bar with one copy left after the choice; the canonical address without `?language=`
- [x] **7. Contract**: `pnpm run generate:api` gives no diff
- [x] **8. Review round 1** (`plan.md` « Review findings »), after merging 15-11's final code with develop: each test seen failing first (the two guard tests, P3-2 and the 15-12 one, under a mutation of the code they protect)
- [x] **9. Review round 2** (PASS, on the fixes): P2-A, P2-B and P3-B in `src/catalog/book-resolution.ts`, P3-A a known limit; tests first, seen failing

## Validation

- [x] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps` (31/12, with 15-11's `a349b8a8` merged: all exit 0)
- [ ] The p95 test of `test/search.e2e-spec.ts` still under 100 ms (`CI=true`, `-t "p95"`): run once here, over budget on a busy machine, see « Result »; left to the pull request’s CI, which refuses to merge over 100 ms
- [x] Browser check with cdt, through `binah-heavy binah-serve`, 390 and 1440 px, `/fr` and `/en` (criterion 9); servers stopped after (see « Result »)
- [x] `binah-heavy ai-flow verify --story`, green on 31/12 at 13ea7ef3 (15-15 and develop merged in)

## Human to-do

- [ ] (before: deploy) Nothing of its own: no migration, no environment variable. 15-11's deploy note still applies.
- [ ] (before: later) Try « Je l’ai » on a book sold in two languages without choosing a language: the copy is listed as « Langue non précisée » (the table, « never a guess »). Say if the studio should ask for the language there.

## Acceptance Traceability

Paths without a prefix are under `apps/api/test/`.

1. → seller-listings.e2e-spec.ts::criterion 1: « Collectif »: the same language joins it, one result; another language is another book, two results
2. → seller-listings.e2e-spec.ts::criterion 2: only other languages: a new printing, grouped, the other unchanged; the next shop joins it; the other lines of the table: ::a language typed: the oldest printing in it, ::a language no printing has, one with none: that one, which takes it, ::no language, one printing: that one, ::no language, several printings: the oldest with none, made when there is none; never a guess
3. → my-books.e2e-spec.ts::criterion 3: the language of a copy on a shared printing: only that copy moves; with the ISBN it is 409, as another rayon
4. → my-books.e2e-spec.ts::criterion 4: the only French copy moved away: its address answers the whole book, stays the French one; its request stays linked; ::criterion 4: deleted: kept while the work has a copy; the last copy of the whole work gone, every printing a shop made goes; ::criterion 4: the last copy of the work moved to another title
5. → my-books.e2e-spec.ts::criterion 5: price, publisher, year or language left out: the copy stays on its printing
6. → works.e2e-spec.ts::story 15-13 (criterion 6): two shops listing the first French copy at the same instant, twenty rounds: one French printing; ::story 15-13 (criterion 6): a copy’s language corrected while another shop’s copy joins the printing it leaves; ::story 15-13: a suggestion whose printing changes language while the publish waits for its key is not joined
7. → isbn-facts.e2e-spec.ts::story 15-13 (criterion 7): a French sheet corrected to the title and author of an English one is 200 and one result; of a French one, or of no known language, 409 (the route answers 204)
8. → apps/web/__tests__/book-page.test.tsx::the choice of language (story 15-13, criterion 8); apps/web/__tests__/books-client.test.ts::the choice of language (story 15-13); apps/web/__tests__/search-listings.test.tsx::opens the page on that language; no filter: the book's address alone
9. → browser check of 31/12/2026, « Result »; the chips’ border: apps/web/__tests__/book-page.test.tsx::a language not chosen is an outlined chip

Review round 1:

- P1, P3-3 → isbn-facts.e2e-spec.ts::story 15-13 (review P1); ::story 15-13 (review P3-3)
- P2-1 → isbn-facts.e2e-spec.ts::story 15-13 (review P2-1), three cases: shared, lone, kept
- P2-2 → seller-requests.e2e-spec.ts::story 15-13 (review P2-2), two cases
- P3-1 → works.e2e-spec.ts::story 15-13 (review P3-1), two cases
- P3-2 → isbn-facts.e2e-spec.ts::story 15-13 (review P3-2)
- P3-5 → apps/web/__tests__/book-page.test.tsx::the choice is said politely to a screen reader
- For 15-12 → seller-listings.e2e-spec.ts::the candidates are the printings of the typed title, never of the whole work

Review round 2:

- P2-A, P2-B, P3-B → isbn-facts.e2e-spec.ts::story 15-13 (review 2, P2-A), (review 2, P2-B), (review 2, P3-B)

## Test Exemption

Assertions replaced by what must now be true, none loosened:

- `my-books.e2e-spec.ts`: « an edit fills blanks only » (another language on a catalogue book: 200 and an English printing; the 409 kept with the ISBN) and « a work the copy holds alone… » (second half: the copy moves, 200).
- `seller-listings.e2e-spec.ts`: « fills blanks only » split: the same language fills blanks, another makes a printing.
- `isbn-facts.e2e-spec.ts`: « review P3: a correction to another work's title » sends the twin's language (`fr`).
- `works.e2e-spec.ts` (criterion 11, 13) and `seller-requests.e2e-spec.ts` (criterion 12): the fixtures type a language; criterion 13 gains a sixth crossing write.
- `apps/web/__tests__/json-ld.test.tsx`: the expected object gains `inLanguage`.
- `works.e2e-spec.ts` (criterion 13, review round 1): « Corriger » joins the old title's work in `de`, no longer `en`. An `en` « Cal Newport » printing of that title exists there, so `en` is the second book P3-3 now refuses (409 in all twenty rounds); the expected statuses are unchanged.

## Result

Built on 15-11 (`cc44a673`), 31/12/2026. No migration, no new variable, no DTO or route changed. Decisions taken while coding are in `plan.md` « While coding (31/12) ».

- API: a publish, an edit and the studio's warning share one choice of printing (the table in `catalog/book-resolution.ts`); an emptied printing stays while its work has a copy; « Fiche à corriger » may name a printing of another known language.
- Web: the choice of language on the book page (`?language=`), a filtered result opens on it, `inLanguage` in the structured data.
- Criteria 1 to 8 are covered by the tests above; criterion 9 (browser) was not done.

Proof so far, targeted only:

- e2e, private database `binah_s1513_test`: 18 files, 348 passed (publishes, edits, drafts, requests, works, ISBN facts, photos, covers, books, home, limits, title links and aliases); then search, stock summary, shop suspension and book-page translation, 4 files, 84 passed, 1 skipped (p95, needs `CI=true`).
- API unit (`catalog`, `listings`, `requests`): 29 files, 194 passed. API typecheck and lint: exit 0.
- Web: 10 files, 442 passed (book page, search listings, books client, JSON-LD, guards), and messages parity, ICU, SEO metadata and client messages before them. Typecheck and lint: exit 0. `lint:deps` and the tokens, messages and native-elements checks: clean.

- `my-books.e2e-spec.ts` once more after its last added case: 33 passed.
- p95 (`CI=true`), once, machine shared (load 4 to 6): **failed**, over 100 ms on `oneOrTwoLetters` 134, `suggestTwoLetters` 138, `filteredBroad` 171, `wordsInLanguage` 186, `usedInCity` 141, `languageAlone` 115, `languageInCity` 115. This branch changes no search code and no migration against `cc44a673`, and 15-11's `## Result` records no p95 to compare with: to measure on a quiet machine (CI) on the merged base.

Not run: the full verify, a build, the browser check.

Review round 1 fixes (31/12, Sonnet), on 15-11's final code merged (`dec4c7d4`, with develop: 08-01, 08-02, 08-11, 13-03). No migration, no new variable, no DTO or route changed.

- Findings P1, P2-1, P2-2, P3-1, P3-2, P3-3 and P3-5 fixed, P3-4 written as a known limit (`plan.md`).
- e2e, private database `binah_s1513_test`, one worker: `works`, `my-books`, `isbn-facts`, `seller-requests`, `seller-listings`, `drafts`: 6 files, 161 passed.
- API unit (`catalog`, `listings`, `requests`, `legal-register.spec.ts`): 30 files, 200 passed. Web: book page, books client, search listings, JSON-LD: 123 passed; messages and ICU: 37 passed.
- API and web typecheck and lint: exit 0 (warnings only). `lint:deps` and the project-name, tokens, messages and native-elements checks: clean.
- Not run: the full verify, a build, the browser check (the announcement has not been heard with a screen reader).

Closing pass (31/12, Sonnet), with 15-11's closing commits merged (`a349b8a8`), the launch checklist regenerated:

- Review round 2 (PASS) fixes `d7d9b0e3` (the SHA 15-12 takes): `works`, `my-books`, `seller-requests`, `seller-listings`, `drafts` and `isbn-facts` on `binah_s1513_test`, one worker, 164 tests. The full run had one failure (the P3-B test, whose author was not « Collectif »: red for the wrong reason); corrected, seen failing without the fix, then `isbn-facts` 44 passed.
- Guards: `legal-register.spec.ts` 3 passed, `no-reference-moderation.e2e-spec.ts` 6 passed, launch checklist `--check`, typecheck, lint, `lint:deps`: exit 0.
- Browser check (private database `binah_s1513_browser`, demo accounts, dummy Cloudinary so no photo shows):
  - book page with French, English and unknown copies, `/fr` and `/en`, 390 and 1440 px; `?language=` `fr`, `en`, `unknown`, `de`, empty; the phone's bar with one copy left (« Ajouter au panier »);
  - a result under the language filter opens on that language (clicked on `/en` 1440; the address checked on `/fr` 390);
  - a shared copy corrected from French to English in the studio moves, the other shop's stays (`/fr` 390);
  - an English copy of a French book added from the studio (`/fr` 390; its photo inserted in the database): one result in two languages;
  - « Ce livre n’est pas celui de la demande » on a « Collectif » request typed in English (step 4, `/fr` 390, `/en` 1440), gone once French is chosen;
  - no page overflow, no console error. One defect, fixed: the languages not chosen had no border and read as plain text (`language-choice.tsx`).
- Not run: the full verify, the closure (the final merge of 15-11 comes first). Not checked: a screen reader, a real phone, a real photo upload.

