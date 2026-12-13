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
- **Assumption (owner absent): no `DESCRIPTION` code.** The description is optional since 04-07, so the missing list has no such code; a field with an error of its own (too long, hidden characters) is `INVALID_FIELDS`.
- **Assumption (owner absent): 15-05 not awaited.** The studio carries 15-03's other-title field itself; 15-05 runs in parallel and only shares message files.
- **Assumption (owner absent): a change draft counts toward the 100 open drafts**; saves are 120 a minute per account (`perUserDraftSave`).
- **Assumption (owner absent): uploads.** An upload held by a draft is kept by the daily cleanup past 23 h; an upload is never shared between two drafts (or a draft and a listing); deleting a draft destroys only the uploads it alone held.
- **Assumption (owner absent): `LISTING_RESERVED`** applies to the direct `PATCH /v1/seller/listings/:id` too, so no route moves a held copy to another edition; the API's `publish: false` on create stays accepted (old clients).
- **Assumption (owner absent): roles.** Saves need the caller's own shop; create, open and publish need it approved (a shop asked for changes keeps its drafts and cannot publish).
- **Assumption (owner absent): one empty draft.** « Ajouter un livre » reuses the caller's newest untouched draft (revision 1), so tapping it twice, or a prefetch, never piles up empty drafts. New drafts keep the edition's cover by default (15-01's box starts checked).
- **Assumption (owner absent): a description saved before 14-02's contact guard** blocks nothing until it is edited (the copy's saved text, unchanged, is not re-judged).
- **Assumption (owner absent): a price or year typed in letters is saved as none**, the field saying its local error; the conflict sentence is a toast; on a phone the preview sits in step 4; « Retirer de la vente » keeps the studio open on the copy, now to put back.
- **Known limit:** the `pagehide` keepalive save may answer 409 when a save is already on its way; the next visit shows the last revision. The draft is created by the GET of `/seller/books/new` (a page, not a link prefetched: no `loading.tsx` there).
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
| 1 | draft created at once, found again elsewhere | see `tasks.md` |
| 2–14 | | see `tasks.md` |
| 15 | browser check | see `tasks.md` |
