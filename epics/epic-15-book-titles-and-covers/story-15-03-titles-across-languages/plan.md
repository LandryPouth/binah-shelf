# Plan — Story 15-03

## Implementation Context

- Execution mode: `STANDARD` (migration, search ranking, writes by sellers that readers' search reads). TDD for the ranking tiers and weights, the auto-match on title and author, the withdrawal cleanup and the tombstone.
- Targets:
  - **Migration `book_title_alias`:**
    - tables `BookTitleAlias` and `BookTitleAliasClaim`, enums, CHECKs, generated `searchTitle` and its GIN `gin_trgm_ops` index;
    - FK `linkedBookId` `ON DELETE SET NULL`; claims `ON DELETE CASCADE` with their listing;
    - rollback file and its test.
  - **API, `catalog`:**
    - `title-aliases/`: the service (create with the checks, claim, match on title and author, withdraw cleanup, remove). It exports one `createAlias(tx, …)` that 15-05's job will call; no outbound call here;
    - `search.service.ts`: the match CTE, the weights and the rank (the second story to land after 15-01 merges `develop` first);
    - `suggest`;
    - the book page DTO;
    - `BookCardDto.matchedAlias`.
  - **API, `listings`:** the create and edit bodies gain `otherTitle: { title, language } | null`; listings call `catalog`'s exported function, never its tables; withdrawal and deletion call the cleanup in the same transaction.
  - **API, `admin`:** `DELETE /v1/admin/title-aliases/:id` only, with its audit; error codes `ALIAS_SAME_AS_TITLE` in the shared list and the `errors` catalogue fr/en.
  - **Web:**
    - `components/seller/book-fields.tsx` (the field and suggestions), the « Mes livres » edit;
    - `components/catalog/book-card.tsx`, the live search row, the book page (line, link, admin removal);
    - messages `titleAlias.*` and the language names.
  - **SEO:** `components/json-ld.tsx`, `alternateName`.

## Decisions

- **Aliases hang on `Book`, not on a new `Work` table.** In binah a `Book` already is one language's printing of a work: editions carry no title, and an English translation with another title is another `Book`. Adding a `Work` level now would rewrite 04-01's model, the summaries and the search for no gain the owner asked for. `linkedBookId` gives the cross-language link. A `Work` level stays a later idea.
- **No `verified` flag; the source sets the weight** (owner, 13/12: the admin does not validate). An open link between two precise editions and a title-and-author match are trusted fully. A title typed by one seller only is published but weighs less (no fuzzy match, ranked after own titles), and leaves with that seller's listing. Two sellers agreeing lift it to full weight.
- **Weights in SQL**, in the match CTE, never in the app.
- **The admin only removes, after the fact, from the book page.** A tombstone keeps the removal: nothing recreates it.
- **The reader always sees `Book.title`**, the printed title. The alias only explains why the book matched.
- **Interface language**: read from the request's locale (12-01), passed to the search like the filters.
- **Split (owner, 13/12).** The Open Library and Wikidata lookup is story 15-05, right after this one. This story ships the seller field, the catalogue match, the search and the admin removal. The alias table already holds the open sources' `source` values and weight, so 15-05 needs no change to it.
- **Two sellers lift a typed title to full weight** (owner, 13/12).
- **Implementation decisions (run of 13/12):**
  - **A claim names the shop** (`BookTitleAliasClaim.storeId`), not the account: a seller is their shop, and « two different sellers » counts distinct shops.
  - **A linked seller title becomes `CATALOGUE_MATCH`.** Assumption (owner absent): once a title and an author match a catalogue book, the title is no longer one shop's word. It gets full weight and stays when that shop withdraws its copy, while the link holds (`aliasLinkHolds`, review round 2). Its claims stay recorded.
  - **The admin's removal tombstones the reverse title too.** The link is symmetric, so removing « Houseboy » on « Une vie de boy » also removes « Une vie de boy » on « Houseboy », in the same transaction and audit line (`after.reverseAliasRemoved`). A seller who types either one again saves the copy, and the title stays removed.
  - **Relevance is one integer from 0 to 15**, read by the cursor: `tier × 4 + 2 (weak title best) + 1 (book not in the page's language)`. The tiers are 0 (exact), 1 (inside the title), 2 (author) and 3 (typo or other words). The cursor's rank range grew from 0–3 to 0–15. `searchScope` includes the page language, so a `/fr` cursor never continues `/en`. Without `lang` (the API called as before), the language bit is 0 and existing orders do not change. The sellers' edition search (`rank()`, `matches()`) is unchanged.
  - **A weak title matches only as typed** (`searchTitle LIKE %query%`). A full-weight title also matches word by word with one edit, like the book's own text. `word_similarity` is computed against the alias's title when the alias found the book.
  - **`matchedAlias` is set only when the alias matched strictly better** than the book's own text, and is in another language than the book. At an equal tier, the book's own title wins and the card shows no line.
  - **Suggestions are asked by edition** (`GET /v1/seller/editions/:id/title-suggestions`), not by book. The form knows the edition a suggestion filled, or the copy's edition in « Mes livres ». A new book that is not in the catalogue yet gets no suggestion.
  - **Re-publishing a withdrawn copy does not bring its title back.** The withdrawal released the claim. The seller types the title again in « Mes livres ».
  - **Language names:** `titleAlias.languages` for fr and en. Any other code falls back to `Intl`'s name rather than the bare code, lower-cased inside a French sentence (« Paru en allemand »). Assumption (owner absent): the spec allowed the code as fallback, and a name reads better.
  - **JSON-LD:** `alternateName` lists full-weight titles only, and `workTranslation` lists linked books on sale. `translationOfWork` is not written: nothing says which book is the original until 15-05 brings a source for it. Assumption (owner absent).
  - **The admin's removal route lives in `listings/`** (`title-alias-removal.controller.ts`), still `DELETE /v1/admin/title-aliases/:id` with `@Roles('ADMIN')`. `admin/` may not read the catalogue (`admin-no-catalog-listings`, 04-08), and `catalog/` may not read identity (`catalog-no-shelf-no-identity`). `listings` may use both through their public faces, and already holds the sellers' title suggestions.
  - ~~**Risk recorded:** a title typed on a draft copy is live at once~~ — superseded by review round 1: a title counts only while a published copy of an approved shop vouches for it.

- Review round 1 fixes (Assumption (owner absent), the safe option each time):
  - An alias's weight is never stored: `aliasIsLive`/`aliasIsFull` (title-aliases.ts) are the one rule, used by the search, the book page and the form's suggestions. ~~"Linked" counts only while the linked book has a public copy in stock~~ — withdrawn by review round 2 (below).
  - ~~A shop's own new sheet linked to a real book lends it a full-weight title while that sheet has a public copy~~ — withdrawn by review round 2 (below).
  - Other titles are in fr or en only (the catalogue's languages); a seller's title in the book's own language is refused.

- Review round 2 fixes (Assumption (owner absent), the safe option each time):
  - **A link holds while both books stand apart from the shops that typed it** (`aliasLinkHolds`). A book stands apart when it has a catalogue edition (not proposed by a shop), or a published copy, of any quantity, in an approved shop that claims neither side of the link. A sold-out book keeps its titles; a deleted book ends the link (`ON DELETE SET NULL`). Only the page's link to the other book (`linkedSlug`) needs a copy in stock.
  - **Taking part in a link is for good** (review round 3). `BookTitleAliasVoucher` records every shop that ever vouched for an alias, kept when its claim goes (a dropped other title, a withdrawal, a republish, a move to another book). `standsApart` excludes those shops for both sides of the link, and any shop that proposed an edition of either book. Assumption (owner absent): a shop that typed a title and then dropped it never helps that link again; another shop, or a catalogue edition, still can. A second shop of the same owner cannot exist (`Store.ownerId` is unique).
  - **A weak title never ranks better than tier 2** (`compositeRank`, review round 3): a title one shop typed alone, even an exact match, comes after the books matched by their author, so an author's name stuffed as another title never comes first.
  - **One shop alone never makes a link.** A shop's own new sheet linked to a real book lends that book nothing: the reverse title stays dark, and the sheet's title stays one shop's word (weak, ranked after the real book). The link holds once another shop lists the sheet, or the sheet gets a catalogue edition.
  - **A title in its book's own language is dark at query time** (`aliasIsLive`), open sources excepted: a book whose language changes later (an edit, a blank filled) hides the title instead of showing it unseen. The row stays, so a language change back restores it.
  - **A removed title also blocks its look-alike spellings** from sellers (`nearTombstone`, review round 3): the same letters once spaces and punctuation are dropped and the look-alike digits read as letters (0→o, 1→l, 3→e, 5→s), on a tombstone of the same book. Never by likeness: a removed decorated title (« X best price ») must not block the real « X ». Assumption (owner absent): a spelling with letters changed (« Hauseboy ») is a new title the admin removes again.
  - **A copy moved to another edition of the same book keeps its claim.** Only a move to another book releases it.
  - **The search runs without JIT** (`SET LOCAL jit = off`, with `work_mem`): the vouching subqueries pushed the estimate over `jit_above_cost`, and compiling took 96 ms of a 150 ms search on 20 000 books (EXPLAIN ANALYZE). Each alias's link and its book's language are now read once, in `alias_text`.
  - `BookTitleAliasClaim.storeId` is indexed (its FK cascades from `Store`), in the story's unmerged migration, which was applied again on the private test database only. Round 3 added `BookTitleAliasVoucher` to that migration: on `binah6_test` the table was created by its own statements and the `_prisma_migrations` checksum row updated to the file's sha256 (recreating the database was refused by the destructive-command hook).

- **Review round 4.**
  - A page link and the JSON-LD `workTranslation` follow the link that holds, never a link one shop made to its own sheet. `bookTitles` gives `linkedSlug` only when `aliasLinkHolds`, and `bookJsonLd` names translations among the trusted titles only.
  - Assumption (owner absent), known risk kept: a single shop's other title that matches another real book by title **and** author (both books sold by other shops) makes a full-weight link, as the spec says (« a title-and-author match is trusted fully », owner 13/12). A wrong one is removed after the fact by the admin (« Retirer ce titre », which tombstones both sides). Making such a link weigh only its vouching would also weaken every true translation typed by one shop, which is the story's main case; the owner may revisit it (listed in « Au retour »).
  - `/v1/search/suggest` keeps `Cache-Control: public, max-age=30`: a title the admin removes can still show in the live search for up to 30 s. Accepted (the full search and the book page are not cached that way).

## Test Plan

- Unit tests: the matcher (title and author, normalised); the weight of an alias by its source and claims.
- API e2e:
  - the seller field (published at once, 14-02 guard, same title, existing alias gets a claim, suggestions);
  - the auto-match on alias and on book creation, never on title alone;
  - the search (full and single-seller weights, both linked books, order by locale, typo, short word), suggest, the book page DTO;
  - withdrawal cleanup, admin removal (roles, audit, tombstone not recreated).
- Migration test: up, rollback, up.
- Web Vitest: the form field and suggestions, the card line in fr and en, the live search row, the book page line, link and admin removal, JSON-LD.
- Browser check (cdt, 390 and 1440 px).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | seller field published, guarded | `apps/api/test/title-aliases.e2e-spec.ts::1. a seller types the other title: published at once, found on /en; a phone or the own title refused` |
| 2 | suggestions in the form | `apps/api/test/title-aliases.e2e-spec.ts::2. the form offers the book's live titles and catalogue books by the same author` |
| 3 | auto-match on title and author | `apps/api/test/title-aliases.e2e-spec.ts::3. a title and an author that match link two books both ways, never a title alone` |
| 4 | linked books ranked by locale | `apps/api/test/title-aliases.e2e-spec.ts::3. a title and an author that match link two books both ways, never a title alone` |
| 5 | typo by weight, short word | `apps/api/test/title-aliases.e2e-spec.ts::5. a typo finds a full-weight title only; a short word never outranks a better own title` |
| 6 | withdrawn with its listing | `apps/api/test/title-aliases.e2e-spec.ts::6. a withdrawn copy takes its lone title with it; a second shop's claim keeps it` |
| 7 | admin removal, roles, tombstone | `apps/api/test/title-aliases.e2e-spec.ts::7. the admin removes a title: no longer matched, journaled, never written again; only the admin` |
| 8 | live search | `apps/api/test/title-aliases.e2e-spec.ts::8. the live search shows the title it matched` |
| 9 | book page line, JSON-LD | `apps/web/__tests__/book-page.test.tsx::lists each title in the reader's words, a link to the linked book on sale, nothing to remove for a reader` |
| 10 | browser check | browser check of 13/12 on `binah6_test` (cdt, 390 and 1440 px), noted in `tasks.md` `## Result` |

## Review findings

### Round 1 — FAIL (abuse, authorization, spec; 2 P1)
- [x] P1 title-aliases.ts createAlias / title-alias.dto.ts:20 — a seller can add a title in the book's own language: invisible on the page and the card, impossible to remove from the UI, but matched by search (hidden keyword stuffing) — fix: refuse `language === book.language` (400 ALIAS_SAME_LANGUAGE) at least for SELLER + e2e; backstop: search ignores same-language aliases (or the admin sees them) — done: SELLER in the book's own language → 400 ALIAS_SAME_LANGUAGE (API, shared codes, web message); e2e « review P1-1 »
- [x] P1 title-aliases.ts link()/releaseClaims + book-resolution.ts:312-321 removeIfOrphan — a single shop creates sheet B, links it to real book A, deletes its draft: A keeps a full-weight reverse title (CATALOGUE_MATCH), with no copy, no claim and no linked book — fix: never rewrite `source`; compute weight at read time (source <> SELLER, or linkedBookId still present, or ≥2 distinct stores) in aliasCtes and bookTitles; a CATALOGUE_MATCH alias whose linkedBookId becomes null is deleted or drops back to weak; ideally no match on a book whose only editions come from the claiming shop; e2e of the scenario — done: `source` never rewritten (only an open source lifts a SELLER row); weight and liveness read at query time (`aliasIsLive`/`aliasIsFull`: open source, or linked to a book on sale, or ≥1/≥2 approved shops with a published copy); a catalogue match whose link is gone or not on sale is dark; e2e « review P1-2 » (draft deleted, then published/withdrawn). The « no match on the claiming shop's own sheet » is not done: see Decisions
- [x] P2 seller-listings.service.ts:~94, my-listings.service.ts:~178 — a title on a draft or withdrawn copy is live and never cleaned up (PATCH on WITHDRAWN re-creates the claim) — fix: only count claims whose listing is PUBLISHED (weight and liveness), or write/release the claim with the publication — done: only claims of PUBLISHED copies in APPROVED shops vouch; e2e « review P2-1 » (draft, publish, withdraw then PATCH)
- [x] P2 tombstone (bookId, language, searchTitle) + any 2-letter code accepted — the admin's removal is bypassed by changing the language (de, zz) — fix: tombstone checked on (bookId, searchTitle) whatever the language; API languages restricted to the catalogue's list — done: tombstone on (bookId, searchTitle) in createAlias, link and suggestions; languages restricted to fr/en (`@IsIn(ALIAS_LANGUAGES)`); e2e « review P2-2 »
- [x] P3 concurrent duplicate → P2002 → 500 on PATCH (onceMoreIfCrossed retries only 40001/40P01) — fix: INSERT … ON CONFLICT DO NOTHING then re-read — done: raw INSERT … ON CONFLICT DO NOTHING then re-read; e2e « review P3-1 » (two shops at once)
- [x] P3 releaseClaims NOT EXISTS on its snapshot can delete an alias another shop just claimed — fix: lock the alias FOR UPDATE before the check — done: the claims' aliases are locked FOR UPDATE (ordered) before the orphan check
- [x] P3 store deleted / approval withdrawn: SELLER aliases with no claim stay live, and claims from non-approved shops count — fix: liveness and weight only count claims from approved stores; cleanup on deletion — done: only approved shops vouch; an alias left with no counted claim is dark (no cleanup job needed, the row stays for the admin)
- [x] P3 apps/api/src/admin/admin.module.ts:9,13 — leftover AuditModule import — fix: remove it — done: import removed
- [x] P3 AC1 — the test checks the codes, not the 14-02 sentence in the seller's language — fix: assert the message and its language — done: web test asserts the 14-02 sentence in fr and en under the field (the API sends rule codes, the sentence is the web's)
- [x] P3 p95 search performance not measured with aliases — fix: add aliases to the 20 000-book perf test (or justify) — done: the 20 000-book perf test seeds other titles (1 in 5, with claims); the search reads aliases set-based (materialised text candidates, vouching shops counted once); p95 green with CI=true
- [x] P3 « Mes livres » edit form: empty field with no hint after republishing (doubt 5) — fix: a short hint, or prefill from the released alias if it still exists — done: a withdrawn copy with no other title shows a line under the field (fr/en); web test

### Round 2 — FAIL (abuse and spec, full diff; 2 P1)
- [x] P1 title-aliases.ts:144 vs book-resolution.ts:252 (setOwnWork), :117 (fillBlanks) — a hidden same-language title comes back when the book's language changes (PATCH en→fr, or null→fr): searchable, invisible, impossible to remove — fix: enforce the rule at query time (aliasIsLive: `a.language IS DISTINCT FROM book.language OR a.source in open sources`, Book joined in alias_text, bookTitles, titleSuggestions), e2e for PATCH and null→fr
- [x] P1 title-aliases.ts:60-63, 91-94 — a sold-out linked book makes the reverse title disappear (headline case « Le Petit Prince » / « The Little Prince » broken); contradicts the spec (CATALOGUE_MATCH full weight, titles survive « not when sold out ») — fix: a link counts while the linked book exists with a PUBLISHED copy (any quantity) in an APPROVED shop, or a non-proposed edition; only linkedSlug (the page link) needs stock; e2e sold out → still found; withdrawn/deleted → gone. The `Assumption (owner absent)` « sold out = no title » is withdrawn
- [x] P2 title-aliases.ts:186-237 linkByCatalogue/linkNewBook — a single shop provides both sides (its own sheet B + the real author) and gets a full-weight title on A, B ranked first; the P1-2 test asserts the abuse — fix: full weight only if the linked book has a published copy from a shop that is NOT among the alias's claimers, or a non-proposed edition (BookEdition.proposedByStoreId); change the P1-2 test to assert this. The assumption « one shop's own sheet lends full weight » is withdrawn
- [x] P3 tombstone on the exact title only (« House boy », « Houseb0y ») — fix: similarity() against the book's tombstones for SELLER writes, or a known limit in Decisions
- [x] P3 apps/api/test/search.e2e-spec.ts:449-467 — perf not representative (aliases = book's own words, none linked, no lang) — fix: 1 in 5 aliases with distinct words, some linked, lang passed
- [x] P3 missing tests: non-approved shop vouches for nothing; deterministic race (P3-1); « linked title stays when its only shop withdraws » — fix: add them
- [x] P3 migration — BookTitleAliasClaim.storeId FK cascade without index — fix: @@index([storeId]) in the story's migration
- [x] P3 JSON-LD translationOfWork absent — fix: note on the epic index for 15-05
- [x] P3 my-listings.service.ts:179-181 — moving a copy to another edition of the same book loses its other title — fix: re-create the claim when the book doesn't change

### Round 3 — FAIL (abuse at query time, full diff; 1 P1)
- [x] P1 title-aliases.ts:66-72 standsApart + :286-296 releaseClaims — one shop gets round « one shop alone never makes a link » by dropping its claim (PATCH otherTitle:null, copy still published): its own copy on B then « stands apart », the link becomes full weight on the real book — fix: record at link time the shops that made it (linkedByStoreId or a table of linking shops) and exclude them from standsApart for good (not only the current claimers); or releaseClaims drops the link when no other shop and no catalogue edition holds it; e2e: sheet published, PATCH otherTitle:null, the real book has neither the title on its page nor in search
- [x] P2 title-aliases.ts:133-139 nearTombstone (similarity ≥ 0.5) — after removing « The Little Prince best price », the real « The Little Prince » is refused for good (a shop can block a book's real title) — fix: only « same letters » (spaces/punctuation removed + homoglyphs 0→o, 1→l, 3→e) or one edit at most; test « X + suffix » removed then « X » accepted
- [x] P3 search.service.ts compositeRank — a weak alias matched « inside » (tier 1) outranks books matched by their author (tier 2): an author's name stuffed as another title comes first — fix: a weak alias never better than tier 2
- [x] P3 story migration edited after being applied on binah6_test (checksum fe4c77… vs f21e6565…) — fix: update the checksum row in binah6_test._prisma_migrations (private DB) or re-create binah6_test from scratch, and note it in tasks.md
- Fixed (round 3): table `BookTitleAliasVoucher` (story migration, rollback, schema) written with each claim and never released; `standsApart` excludes past vouchers and the shops that proposed an edition of either book; `nearTombstone` compares `sameLetters` (no trigram); `compositeRank` caps a weak title at tier 2; `binah6_test` got the new table and the new checksum. Five e2e tests in `title-aliases.e2e-spec.ts` (« review round 3 … »), each red on the code before the fix: PATCH `otherTitle:null` with the copy published, withdraw then republish, a shop vouching on another shop's sheet then dropping it, a decorated title removed then the real one accepted (look-alikes still refused), an author's name typed as a title ranked after the author's books.

### Round 4 — PASS (full diff, blind then prior findings; 0 P1)
- [x] P2 apps/api/src/catalog/title-aliases/title-aliases.ts:411 + apps/web/lib/seo.ts:85,92 — `linkedSlug` and JSON-LD `workTranslation` ignore `aliasLinkHolds`: one shop's alias on a real book links its readers to the shop's own sheet — fix: `linkedSlug` only when the link holds (and stock), `workTranslation` filtered on holds/fullWeight; e2e: X's alias on A names X's own sheet B → A has `linkedSlug: null`, no `workTranslation`. — done: `linkedSlug` needs `aliasLinkHolds`, `workTranslation` only among trusted titles; e2e « review round 4 P2-1 », web test « a page link the search does not trust fully »
- [~] P2 title-aliases.ts:246-256,68-77 + search.service.ts:184 — one shop's alias that matches another real book by the same author makes a full-weight link and ranks its book above the real one on its own exact title — fix: a link created from a single shop's SELLER alias weighs only what its vouching weighs (full only with an open source or 2+ vouching shops); e2e for the « The Old Man and the Medal » scenario. — kept as the spec's trust model (title-and-author match = full weight, owner 13/12), recorded as a known risk in Decisions and « Au retour»; the admin's removal tombstones both sides
- [x] P3 apps/web/components/search/use-filter-preview.ts:42 — no `lang` sent — fix: pass `lang` (or comment why not). — done: `lang` from the page locale; asserted in search-filters.test.tsx
- [x] P3 /v1/search/suggest Cache-Control — a removed alias lingers until max-age — fix: one line in Decisions (or shorter max-age). — done: recorded in Decisions (30 s)
- [x] P3 title-aliases.ts:357-360 — admin removal misses a reverse alias linked to a third book — fix: tombstone the reverse by (book, normalised title) too, with a test. — done: the reverse is the one linked back, or else this book's own title in its language there; e2e « review round 4 P3 »
