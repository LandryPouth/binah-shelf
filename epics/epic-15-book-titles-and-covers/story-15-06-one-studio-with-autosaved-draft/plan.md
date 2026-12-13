# Plan — Story 15-06

## Implementation Context

- Execution mode: `STANDARD` (a migration, new seller routes with ownership checks, a publish path reusing the create and update rules). TDD for the missing codes, the publish transaction (new, published, withdrawn, old draft listing), the revision conflict, the reservation rule, ownership, limits and the photo cleanup.
- Targets:
  - **Migration `listing_draft`:** table `ListingDraft` (FKs to `Store`, `User`, `Listing` `ON DELETE CASCADE`), partial unique index on `listingId`, rollback file and its test.
  - **API, `listings`:**
    - `drafts/`: controller (`@Roles('SELLER')`, approved shop as today's `getListingShop`), service (create, open for a copy, save with revision, publish, discard), `missingFor`;
    - publish calls the existing create and update paths inside one transaction (extract their bodies into functions taking `tx` if needed; no copy of their rules);
    - `photo-cleanup.service.ts`: keep uploads a draft holds;
    - `PER_USER_LIMITS.perUserDraftSave`, error codes `DRAFT_CHANGED`, `DRAFT_INCOMPLETE`, `DRAFT_LIMIT`, `LISTING_RESERVED` in the shared list and the `errors` catalogue fr/en.
  - **Web:**
    - `app/[locale]/(seller)/seller/studio/[draftId]/page.tsx`, `components/seller/studio/` (`ListingStudio`, steps, step bar and list, `useDraftAutosave`, indicator, missing list);
    - `/seller/books/new` and `/seller/books/[id]` become entry points (create or open the draft, then redirect);
    - `my-books.tsx` and `lib/my-books.ts`: « À compléter » panel, « Modifications non publiées », the filter;
    - remove `listing-form.tsx`, `listing-editor.tsx`, and `createListing`'s draft branch; move `Section`, `previewOf`, `ClearBook` into the studio;
    - messages `studio.*` fr and en.
  - **Docs:** `docs/product/business-rules.md`: a published copy changes only when its changes are published.

## Decisions

- **A separate `ListingDraft` table, not nullable `Listing` columns.** `Listing` feeds the stock summaries, the search and the shelves through triggers that assume a book, an edition and a price; making them nullable for drafts would touch every one of them. A draft row holds what is typed, `jsonb`, and the publish path writes a `Listing` with today's rules.
- **One draft model for creating and changing.** `listingId` null = a new copy; set = changes to that copy. So one studio, one save route, one missing list, one publish.
- **A published copy changes on « Publier les modifications » only.** Autosave on a live copy would show half-typed prices to readers.
- **Revision number, not last-write-wins**, so a second device never overwrites silently.
- **Missing codes in the API, sentences in the web.** Same rule as 12-02: the API says codes, the reader's language is the web's job.
- **No `localStorage`.** The server holds the draft, so another device finds it; offline changes wait in memory and are sent on reconnect.

## Test Plan

- Unit tests: `missingFor` (each code, the 1–6 pictures rule with a kept cover), the debounce and flush of `useDraftAutosave` with fake timers, the conflict merge.
- API e2e: create, save (half-filled, field errors kept, guard kept and blocking), revision conflict, publish each of the four cases, reservation rule, discard, delete with uploads, ownership (404 other shop, 401, 403), limits (429, `DRAFT_LIMIT`), photo cleanup keeping draft uploads.
- Migration test: up, rollback, up.
- Web Vitest: the studio steps at both widths, the indicator states, the missing list links, « À compléter », the entry pages' redirects, no native element.
- Browser check (cdt, 390 and 1440 px), criterion 15.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | draft created at once, found again elsewhere | |
| 2 | debounced save, indicator, retry | |
| 3 | half-filled accepted, field errors kept | |
| 4 | contact guard kept, blocks publish | |
| 5 | pictures rule 1 to 6 | |
| 6 | publish a new copy | |
| 7 | change to a published copy waits for publish | |
| 8 | reservation rule, order snapshot | |
| 9 | revision conflict | |
| 10 | ownership and roles | |
| 11 | limits | |
| 12 | photo cleanup keeps draft uploads | |
| 13 | old draft listings open in the studio | |
| 14 | one studio, old screens gone, shadcn, no hard-coded text | |
| 15 | browser check | |
