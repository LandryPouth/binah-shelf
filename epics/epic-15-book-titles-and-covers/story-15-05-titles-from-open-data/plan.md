# Plan — Story 15-05

## Implementation Context

- Execution mode: `STANDARD` (outbound lookup to two fixed hosts, writes that readers' search reads, a migration). TDD for the sure-link rule, the budget and the retry dates, the tombstone and the guard.
- Targets:
  - **Migration `book_edition_title_links`:** `BookEdition.titleLinksStatus` (enum) and `titleLinksCheckedAt`, a partial index on editions to look up; rollback file and its test.
  - **API, `catalog/title-links/`:**
    - port `TitleLinkSource` (`linksFor(isbn13): Promise<SureLink[] | 'UNKNOWN'>`), adapters `OpenLibraryTitleLinks` and `WikidataTitleLinks`, a fake for tests;
    - the job under the 14-04 lock, reading the queue by `titleLinksStatus` and dates;
    - writes through 15-03's exported `createAlias(tx, …)`; never into the alias tables directly.
  - **API, `listings`:** queue the edition when a create or an edit gives it a valid ISBN-13 (sets the status to null in the same transaction), no outbound call.
  - **Shared:** the Open Library budget and User-Agent from 15-01's `catalog/covers/` (one budget for the process).
  - **Docs:** `docs/product/data-sources.md`.

## Decisions

- **A job, not the request.** The seller's form never waits on Open Library or Wikidata; it shows what the job already found, through 15-03's suggestions.
- **Sure means two precise editions.** A missed link costs nothing; a wrong one shows a wrong title to every reader. So a label alone writes nothing.
- **No new alias table or source value.** 15-03 already has `OPEN_LIBRARY`, `WIKIDATA` and their weight.
- **The admin only removes**, from the book page (15-03). The tombstone binds this job too.
- **Assumption (owner absent): `UNKNOWN` with no date is the queue.** The spec's three states stay the only ones: a seller's create or edit sets `UNKNOWN`/`NULL` on an edition with an ISBN and no state yet (`queueTitleLinks`, end of `resolveBook`, same transaction); existing editions stay `NULL`, so nothing is backfilled (out of scope). CHECKs: a state needs an ISBN, `FOUND`/`NONE` need a date. When an ISBN is moved away from an edition (04-07's `byIsbn`), its state goes with it, so the next ISBN is looked up afresh.
- **Assumption (owner absent): the budget is 15 a minute, not 20.** 15-01 lowered the process budget to 15 (under Open Library's 100 per 5 minutes per IP); this story shares that one object (moved to `common/open-library/`, with the identity), one lookup per HTTP request (up to 3 per edition). The job takes 5 editions every 2 minutes, half the budget at most, the sellers' covers keep the rest.
- **Assumption (owner absent): sure = same work.** Open Library's `translation_of` is a label (no edition behind it) and is never enough alone; an edition of the same work with its own key, one known language, a title and its own ISBN-13 is. Wikidata: an edition item of the same work (P629/P747) with exactly one P407 (as P218 ISO code) and one P1476. The book's language is the catalogue's, else the looked-up edition's own.
- **Wikidata by ISBN: every hyphenation.** P212 is stored hyphenated and the split needs the ISBN agency's ranges; the query asks the 28 possible splits at once (`VALUES`), digits and hyphens only.
- **Kind.** The first title of a language is `TRANSLATION`, a further one (already on the book, or written earlier in the run) `VARIANT` (spec edge case). Same title from both sources: 15-03's unique row keeps the first (Open Library is asked first).
- **Status.** Any source unavailable → `UNKNOWN` (dated, retried next run); else `FOUND` if a title was created or kept, else `NONE` (a tombstoned or guard-refused title counts as none).
- **Review round 1 (13/12), Assumption (owner absent) where noted:**
  - *Budget (P2-1):* the job asks `OpenLibraryBudget.take(now, 'half')`, refused past 7 of the minute's 15, and takes 2 editions a run (6 to 8 requests); the covers always keep 8.
  - *Fair queue (P2-2):* one slot of each run goes to the oldest dated edition (a retry or a 30-day look again); the rest turn by turn across the proposing shops (`ROW_NUMBER() OVER (PARTITION BY proposedByStoreId)`). No per-shop daily cap: the turn already bounds one shop to its share, and the budget bounds the cost.
  - *This book (P2-3):* a source's links count only when the looked-up edition's own title is the book's (same letters, or one of the two followed by a subtitle: `isThisBook`); Wikidata's query reads the edition's P1476 for it. A wrong or borrowed ISBN gives NONE.
  - *`translationOfWork` (P2-4):* deferred, dated in the epic index (decision 9): the job keeps no record of which edition is the original.
  - *Faults (P3-2, P3-3, P3-4):* `InvalidIsbn` is the only error read as « nothing »; any other fault of a source is reported (`reportCronError`) and makes the edition `UNKNOWN`. An edition whose write throws is set aside (`UNKNOWN`, dated, one more attempt) and the run goes on. New column `titleLinksAttempts` (in this story's migration): past a second failure in a row the edition waits 2^(attempts − 1) minutes, at most a day; back to 0 once `FOUND`/`NONE` or queued again. On `binah10_test` the column was added by the migration's own statements and the `_prisma_migrations` checksum updated (the migration is unmerged; recreating the database is the human's).
  - *Lock key (P3-1):* 7; 6 is 11-01's notification sweep on its branch.
  - *50 editions (P3-5):* accepted as is, written in the spec's edge cases (a missed link costs nothing; paging would spend the budget).
  - *One work (P3-6), 2 titles a language (P3-7):* an omnibus edition gives nothing on either source; at most 2 titles per language per edition, the most frequent spelling first (`capPerLanguage`).
  - *Answers (P3-8, P3-10):* bodies are read up to 2 MiB in bytes (declared length, then as they come); a 200 that is not JSON is `UNKNOWN`. A redirect to `/books/OL…M` with or without `.json` is followed, and one merged record (`/type/redirect`).
  - *Notes:* a seller who joins an edition never queued queues it (a partial backfill on touch, harmless, under the same budget). `listings/public` re-exports `OpenLibraryBudget` for the covers' e2e test only; kept (one budget object, `common/` is reachable from both modules). No browser check of this story: what readers see is 15-03's line, proven at the API here (search `matchedAlias`, book page `otherTitles`); a job-written title in dev needs a network call.
- **No network in tests.** Real adapters get a played `fetch` in the e2e; `createTitleLinkSources` gives `noNetwork` under `NODE_ENV=test` (its own: `common/images`' one may not be imported from catalog).

## Test Plan

- Unit tests: the sure-link rule on fake Open Library and Wikidata answers (each refused shape of criterion 3); the retry dates; the 50-editions cap.
- API e2e: the job end to end with the fake adapters (criteria 1, 2, 5, 6, 8), the contact unset and the budget (4), no outbound call in the seller's request (7), search finding the book by the alias.
- Migration test: up, rollback, up.
- No browser check of its own: what readers see is 15-03's line, already checked there; one cdt pass on `/fr` searching an alias written by the job in dev is enough (390 and 1440 px).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | Open Library sure link published | apps/api/test/title-links.e2e-spec.ts::1. a sure Open Library link: « Houseboy » published at once, found on /fr with the line, the edition FOUND and never asked again |
| 2 | Wikidata sure link published | apps/api/test/title-links.e2e-spec.ts::2. a Wikidata edition item with P407 and P1476: the alias with source WIKIDATA and the item's QID |
| 3 | unsure answers write nothing | apps/api/test/title-links.e2e-spec.ts::3. a work label alone, an edition with no language or no title, or one in the book's own language: nothing written, NONE |
| 4 | contact unset, budget, retry dates | apps/api/test/title-links.e2e-spec.ts::4. no contact: no request leaves; budget spent: UNKNOWN, looked up at the next run; NONE 29 days ago not again, 31 days ago again |
| 5 | tombstone respected | apps/api/test/title-links.e2e-spec.ts::5. a title the admin removed (15-03) is not written again from another edition of the book |
| 6 | catalogue match after the job | apps/api/test/title-links.e2e-spec.ts::6. the alias links a catalogue book of the same author both ways, never one by another author |
| 7 | no outbound call in the request | apps/api/test/title-links.e2e-spec.ts::7. a seller's copy with an ISBN-13: no outbound call in the request, the edition queued; one with no ISBN is never queued |
| 8 | 14-02 guard on found titles | apps/api/test/title-links.e2e-spec.ts::8. a title carrying a phone number or a link is not written (14-02 guard), the edition NONE |

## Review findings

### Round 1 — PASS (full story diff; 0 P1)
- [x] P2 title-links.job.ts:16-21 — the job spends the whole 15/min Open Library budget in ~10 s, starving sellers' cover lookups — fix: reserve-aware take (leave N for covers) or a job sub-budget / spacing; unit test: a cover lookup still succeeds after a full job run.
- [x] P2 title-links-queue.ts:10-14, title-links.job.ts:84 — one shop can flood the FIFO queue (30 listings/min vs ~3 600 lookups/day), undated rows starve retries — fix: ration per shop per run (round-robin) and/or per-shop daily cap; dated UNKNOWN/NONE get a share of each batch; e2e: 20 editions from one shop + 1 from another → the other is in the first batch.
- [x] P2 sure-links.ts:78-135 — the looked-up edition is never matched to the Book (wrong/borrowed ISBN writes full-weight titles of another work, bypassing 15-03's single-seller weight) — fix: write only when the own edition's normalised title (or the work's author) matches the Book; else NONE; e2e.
- [x] P2 epic index decision 9 — `translationOfWork` (JSON-LD) silently dropped — fix: implement, or a dated deferral in plan.md Decisions and the epic index.
- [x] P3 cron-lock.ts:22 — key 6 collides with 11-01's NOTIFICATION_SWEEP — fix: use 7.
- [x] P3 title-links.job.ts:102 — no per-edition catch: one bad edition blocks the queue — fix: catch, UNKNOWN with date, log, continue.
- [x] P3 title-links.job.ts:93-98 — catch-all turns bugs into NONE — fix: narrow to invalid ISBN; else UNKNOWN + Sentry.
- [x] P3 title-links.job.ts:82,147 — UNKNOWN never backs off — fix: exponential backoff capped at 1 day (or NONE after N).
- [x] P3 open-library-title-links.ts:46 — only the first 50 entries read in OL order — fix: page until 50 eligible (in budget) or accept the limit in spec. (Accepted in the spec's edge cases.)
- [x] P3 open-library-title-links.ts:44 + Wikidata — multi-work editions borrow another work's translations — fix: require exactly one work.
- [x] P3 title-links.job.ts:128-146 — no per-language cap on variant titles — fix: cap 2 per language, most frequent first.
- [x] P3 title-link-source.ts:30-33 — body read before size check (chars not bytes); 200 non-JSON → NONE — fix: stream/limit bytes; non-JSON → UNKNOWN.
- [x] P3 spec.md — 20/min vs 15 in code — fix: align the spec on 15.
- [x] P3 open-library-title-links.ts:8 — redirect without `.json` or `/type/redirect` → silent NONE — fix: accept both forms, follow one redirect.
- [~] P3 notes — (stated in Decisions; verify runs committed at close; browser check not done: no job-written title in dev without a network call, the display is 15-03's and proven at the API; the budget re-export kept, reason in Decisions) — partial backfill on touch not stated; browser check skipped; untracked verify jsons; `OpenLibraryBudget` re-exported by listings/public — fix: state in plan, try a browser check with a seeded alias on a private DB, commit the runs at close, export from a better place or note it.
