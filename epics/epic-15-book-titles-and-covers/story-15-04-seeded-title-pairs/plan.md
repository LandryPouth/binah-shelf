# Plan — Story 15-04

## Implementation Context

- Execution mode: `STANDARD`: data written by an importer into a table a reader's search reads, and an import inside the book creation transaction. TDD for the matching (title **and** author), idempotence and the never-recreate rule.
- Targets:
  - **Data:**
    - `apps/api/src/catalog/title-pairs/title-pairs.json` and its schema test;
    - the build script `apps/api/scripts/title-pairs/build.ts`, run by hand only, excluded from CI and tests;
    - the attach script `title-pairs:attach` in `apps/api/package.json`.
  - **Code:**
    - `catalog/title-pairs/` (loader, matcher, `attach`);
    - the book creation path of `listings` (04-04 / 04-07) calls `attach` through an exported function of `catalog`, never its tables;
    - no migration: 15-03's tables and tombstone are enough.
  - **Docs:** `docs/product/data-sources.md`.

## Decisions

- **The pairs live in a committed file, not in a table**, until a book needs them:
  - it is reviewable in a PR;
  - it carries each row's licence;
  - it is re-buildable by the script;
  - a pair for a book not yet sold costs no row.
- **Title and author must both match**, normalised with `binah_normalise`: two books are never linked on a title alone.
- **Pairs are applied at once, with no validation** (owner, 13/12): title **and** author must match, and the source is open. The admin only removes a wrong one after the fact.
- **Last of all epics** (owner, 13/12): the seed list then includes the books sellers really list.
- **The build script calls open sources only, by hand.** No test or CI job reaches the network; the seed list of works to look up is in the script, so the run is reproducible.

## Test Plan

- Unit tests:
  - the file's schema (count, sources, licences, no duplicates, the three allowed sources only);
  - the matcher (title and author, normalisation, pen names).
- API e2e:
  - `attach` over a catalogue: idempotent, links both ways, wrong author, removed not re-created;
  - book creation by a seller attaches in the same transaction;
  - search finds an attached alias at once.
- No browser check: no new screen. A quick search for a seeded title on `/fr` and `/en` is noted in the Result.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | the file | |
| 2 | attach, idempotent | |
| 3 | linked both ways | |
| 4 | author must match | |
| 5 | on book creation, live at once | |
| 6 | removed not re-created | |
