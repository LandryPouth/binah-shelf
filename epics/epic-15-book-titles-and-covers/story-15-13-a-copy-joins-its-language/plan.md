# Plan — Story 15-13

## Implementation Context

- Execution mode: **`STRICT`**: which book a seller's copy is, and which printing is deleted. No migration, no money. TDD for the table, the language correction, the deletion and the crossings.
- Starts from `develop` once 15-11 is merged. One reviewer a round, two passes in a row to close.

## Decisions

- **P1-2, looking the book up.** `workKey` when it is not null (indexed, 15-11), else `searchTitle` and `searchAuthor` equal, as today. The key alone would make a new book for every seller of a « Collectif » title.
- **P1-3, the language of a copy.** It moves; nobody else's copy changes. Refused: changing the shared printing (it relabels other shops' copies), and keeping the 409 (the seller has no way out).
- **P2-1, the emptied printing.** Kept while its work lives elsewhere. Refused: « kept whenever a sibling exists » (the review's wording): two emptied printings would each keep the other for ever.
- The ISBN rule is checked first, as today. It accepts the printing's title and author, or the same work by its key (review round 2, P2-B): « Newport, Cal » with the ISBN of « Cal Newport » joins it. Another title, or another author, is still 409 `ISBN_OTHER_BOOK`.
- The choice of language is computed by the web from the offers' `language` (15-11): no new field.
- `replace`, not `push`: each choice would else add a step before leaving the page.

While coding (31/12):

- **15-11 moved after this plan** (the code wins): its final review added `bookJoined`, the studio's « un autre livre » warning, which read « the oldest book of this title and author ». It now makes the same choice as the publish (`choosePrinting`), and says whether a new printing would be grouped, so a « Collectif » request is warned about when the publish would make another book. Its 409 known limit on « Corriger » is solved by task 5.
- **A language typed is part of the suggestion**, also over a suggestion that has none (the plan said « when both are known »): a change draft opens with `fromEditionId` = the copy's own edition, so a copy of no language edited to French would never move to the French printing. A language left out keeps the suggestion.
- **The suggestion is read again once the works are locked**: its printing's only copy may take another language while the publish waits, and the copy typed « en » would land on it. Its edition is still locked first (the one lock order).
- **Relabelling excludes a source's or the owner's language** (`mayRelabel`): with the ISBN taken out of the form, `setOwnWork` would keep that language and drop the typed one without a word. The copy moves to a printing of the language typed instead. With the ISBN typed, the ISBN still wins (no change).
- **The author respelt by the one holder is written** (« Newport, Cal » → « Cal Newport »): before this story such a correction moved the copy to a new book; by the work's key it now stays, and the correction would be lost. Shared, catalogue's or source facts: kept.
- Among printings of no language, the copy's own is preferred (edge case « becomes French for all »).
- A catalogue printing keeps every printing of its work, empty shop ones included, also when the last copy of the whole work goes (« or is the catalogue's »).
- Language and rayon changed together on a shared printing: the copy moves, no 409 on the rayon; the printing joined keeps a rayon it has, takes the typed one when it has none (as any join). The 409 on the rayon is when the copy stays.
- Page: under a chosen language the rows and button names still say the language (the book's offers differ). The language links keep `?listing=` only where that copy shows, else it would cancel the choice. The links keep the address's slug. They are `Link`s with the shadcn `buttonVariants`, as `EmptyState`.
- JSON-LD `inLanguage`: the known languages of the offers (an array from two), with no offer the printing's.
- **15-11 tests adjusted beyond the list below** (fixtures only, assertions kept): `works.e2e` criterion 11 types `fr` and `en` (two untyped publishes now join one printing); `seller-requests.e2e` criterion 12 types the offered language (`request-world.ts` takes it), and gains the untyped case: a third printing, the request still found.
- `generate:api` not run (it builds the API): no DTO or controller changed.

### Assumptions (owner absent)

- Assumption (owner absent): a seller may correct their copy's language even when other shops sell the book; only their copy moves.
- Assumption (owner absent): with an ISBN Binah knows, the ISBN's language wins; a wrong sheet goes through « Signaler une erreur », as in 15-07.
- Assumption (owner absent): the choice of language is in the address, not kept in the browser.

## Targets

### API

- `catalog/book-resolution.ts`:
  - `workOf` becomes `printingOf(tx, book, leaving?)`. `lockWorks` (15-11) is already held, so what it reads cannot change under it. Read every candidate (`id`, `language`, in `createdAt`, `id` order), then choose in TypeScript, in this order:
    1. an edit whose own printing is a candidate, and whose typed language is absent or equal: that one;
    2. a language typed and a candidate has it: the oldest;
    3. an edit, a language typed, the own printing is a candidate, made by a shop (no edition with `proposedByStoreId` null) and holds no other copy: that one (`setOwnWork` changes its language);
    4. a language typed and a candidate has none: the oldest such (`fillBlanks` writes it);
    5. no language typed: the only candidate, else the oldest with no language;
    6. else a new one.
    The one chosen is locked `FOR UPDATE`, as today.
  - `bySuggestion`: unchanged also means the same language, when both are known.
  - `setOwnWork`: no rule changes; its 409 on the language is now reached only through an ISBN. Say so in its comment.
  - `removeIfOrphan`: the edition as today; then, under `lockWorks`, the shop-made printings of the work with no copy go only when no printing of the work has a copy or is the catalogue's. The caller passes the work's lock: `remove` and the edit already hold it.
  - The file's header comment (rule 3) says the table.
- `catalog/isbn-facts/isbn-facts.service.ts`, `correct`: the twin only when `"language" IS NULL`, or the corrected language is null, or both are equal.
- No change in `listings/`, except comments. No DTO change; `generate:api` must give no diff.

### Web

- `lib/books.ts`: `offersIn(book, language, marked)`, pure: the offers kept, shops, lowest, highest. Used by the header, the list and the phone's bar. JSON-LD keeps every offer and gains `inLanguage`.
- `app/[locale]/(reader)/books/[slug]/language-choice.tsx` (new, localised `Link`, `replace`, `scroll={false}`), `page.tsx`.
- `lib/search.ts`: `bookHref(slug, language?)`; the results list passes the filter's language when there is one (the live search has no filter: unchanged).
- Messages fr/en, `lib/client-messages.ts` if a client segment needs them. `BOOK_SHARED`'s sentence stays true: no change.

## Tests that will move, and why

| Test | Today | Becomes | Why |
|---|---|---|---|
| `my-books.e2e-spec.ts` « an edit fills blanks only, and never another shop's copy (404) » | `language: 'en'` on a catalogue book in `fr`: 409, nothing written | 200: the copy is on a new English printing; the catalogue's stays `fr`, `rayon: null`. The 409 is kept in a new case with the ISBN, and one with a set rayon | P1-3 |
| `my-books.e2e-spec.ts` « a work the copy holds alone takes the language and rayon typed; a shared one says so (review P2-3) » | second half: `fr` on a shared `en` book is 409 | 200: the copy moves, the other shop's copy and the book stay `en`. First half **unchanged** | P1-3 |
| `seller-listings.e2e-spec.ts` « fills blanks only: a shared work keeps its language, gains a genre it had not » | a second shop typing `en` joins the `fr` book | split: same language, blanks filled (every assertion kept); `en`, a new printing, the French one untouched | the table |
| `isbn-facts.e2e-spec.ts` « review P3: a correction to another work's title and author is 409 » | 409, the twin in the fixture's language | the correction sends the twin's language; same assertions. New case: another language, 200 | the twin rule |
| `my-books.e2e-spec.ts`, deletions (« editing the author… », « deleting a draft… ») | the emptied book goes | **unchanged**: one printing only | |
| `isbn-facts.e2e-spec.ts` « keeps the source's language » | | **unchanged** | the ISBN wins |

No assertion is loosened: each 409 removed is replaced by what must now be true for the copy, for the other shop's copy and for the book left.

## Test Plan

- `seller-listings.e2e-spec.ts`: each line of the table, « Collectif », « Newport, Cal », two shops at once.
- `my-books.e2e-spec.ts`: criteria 3, 4, 5, 6.
- `isbn-facts.e2e-spec.ts`: criterion 7. `works.e2e-spec.ts`: the crossing rounds with language corrections.
- Web Vitest: `offersIn`, the choice, `?language=`, the filtered result's address.

```bash
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/my-books.e2e-spec.ts
pnpm --filter @binah/web exec vitest run __tests__/book-page.test.tsx
heavy pnpm run typecheck
binah-heavy ai-flow verify --story    # once, at the end
```

## Acceptance Traceability

| # | Criterion | Proof (to write) |
|---|---|---|
| 1 | « Collectif » | `apps/api/test/seller-listings.e2e-spec.ts` |
| 2 | the table, « Newport, Cal » | `apps/api/test/seller-listings.e2e-spec.ts` |
| 3 | the language corrected | `apps/api/test/my-books.e2e-spec.ts` |
| 4 | the emptied printing | `apps/api/test/my-books.e2e-spec.ts` |
| 5 | an edit stays | `apps/api/test/my-books.e2e-spec.ts` |
| 6 | writes that cross | `apps/api/test/works.e2e-spec.ts` |
| 7 | « Fiche à corriger » | `apps/api/test/isbn-facts.e2e-spec.ts` |
| 8 | the choice on the page | `apps/web/__tests__/book-page.test.tsx`, `apps/web/__tests__/search-listings.test.tsx` |
| 9 | browser check | `tasks.md`, `## Result` |

## Situations for the review

1. A seller corrects the language of a copy several shops share: only theirs moves, and their photos, price, stock, cart lines and shelves follow the copy.
2. Every way a printing can be left empty (edit, deletion), and who still points to it: a request, a view, an other title.
3. A language typed with an ISBN: known here, known by the source, unknown, removed from the form.
4. A draft opened for a request, published in the other language (15-11, criterion 12).
5. A copy held in a checkout.

## Known limits

- An emptied printing kept for its work still counts among « several languages » (review round 1, P3-4): a seller who types no language then gets a « Langue non précisée » printing. The spec allows it.
- The owner's corrected text is protected only while an edition on the printing carries it. When the last copy of the corrected edition is deleted, that edition goes and the printing (kept for its work) keeps the text with no provenance: a later source's ISBN may respell it (review round 2, P3-A).

## Review findings

### Round 1 — FAIL (Opus, situations and code)

- [x] P1 `catalog/isbn-facts/isbn-facts.service.ts`, `correct`: once two printings of one title and author share a language (or one has none, born when a copy is listed without a language), « Corriger » of the other with title, author and language unchanged answers 409 `FACTS_SAME_AS_OTHER_BOOK`. Fix: the twin check only when the correction changes the compared title or author, or sets another language; language alone: known languages only.
- [x] P2-1 `catalog/book-resolution.ts` (`printingOf`, `editionOf`, `setOwnWork`): a source's edition put on a shop's printing spelt otherwise (« Newport, Cal ») leaves the printing's text, so the same facts sent again are 409 `ISBN_OTHER_BOOK`; also a lone seller adding the ISBN to their own copy. Fix: every edition on the printing typed by a shop: the source's title and author are written on it (same compared key); a source's or the owner's facts kept, and the same facts again are not a 409.
- [x] P2-2 `requests/seller-requests.service.ts`, `listings/copy-published-hooks.ts`, `listings/drafts/drafts.service.ts`: `DraftForRequest` has no `language`, so the « un autre livre » warning ignores it (« Collectif »: missed with only `fr` and a draft in `en`; false with `fr` and `en`, request on `fr`, draft in `fr`).
- [x] P3-1 `catalog/book-resolution.ts`, `resolveBook`: a printing with no key is locked by its id by « Corriger », but a publish locks only the typed text, so a copy can land on a printing retitled meanwhile. Fix: the candidates' ids locked with `lockWorks`, then read again.
- [x] P3-2 no test protects « never respell a source's author » (`setOwnWork`, `typedOnly`).
- [x] P3-3 the twin check compares exact text while resolution compares by key: « Cal Newport » corrected in `fr` beside a `fr` « Newport, Cal » is accepted. Fixed with P1.
- [x] P3-4 an emptied printing still counts as « several languages », so a seller typing no language gets a « Langue non précisée » printing. Allowed by the spec: a known limit, no code.
- [x] P3-5 choosing a language on the book page says nothing to a screen reader: a polite live message with the language and the number of shops, `fr` and `en`.

Decided while fixing (Sonnet):

- P1: the correction « changes the title or author » when their compared key changes (the normalised text when there is no key). Another spelling within the key makes no second book, so it is not checked either. Removing the language sets none: nothing is compared.
- P2-1: the source's text is written on a printing whose editions are all typed by a shop, the catalogue's own included (their `factsSource` is `SELLER`). Where the text is kept, rule 1 also accepts the facts stored for the ISBN, for an edition a source or the owner filled, when they are the same work; the studio's warning reads the same function.
- P3-1: the ids of the printings with no key are locked, then the names read again until none is new (`lockNamedWorks`).

### Round 2 — PASS (Opus, on the fixes)

- [x] P2-A `catalog/book-resolution.ts`, `writeSourceText`: the guard counted only `factsSource <> SELLER`, but a catalogue edition is `SELLER` by default, so a shop's ISBN let a source rewrite the case, accents or author order of the owner's catalogue printing. An edition that names no shop now keeps the text too.
- [x] P2-B `namesHeld`: after a source respelt a shared printing, a shop sending its own unchanged edit with its own ISBN got 409 `ISBN_OTHER_BOOK`. The work's key is accepted for every held edition, whatever its `factsSource`; the read of the stored facts was then redundant and is gone.
- [x] P3-B `bookJoined`: for an ISBN no edition holds yet, the studio's warning reads the source's language (`isbnFacts`, FOUND) as the publish does.
- [x] P3-A: a known limit, no code (« Known limits »).

Tests, in `apps/api/test/isbn-facts.e2e-spec.ts` (« review 2 »), the three seen failing before the fix.
