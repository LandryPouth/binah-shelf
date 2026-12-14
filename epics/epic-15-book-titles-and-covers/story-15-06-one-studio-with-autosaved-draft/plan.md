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
- **Assumption (owner absent): one empty draft.** « Ajouter un livre » reuses the caller's newest untouched draft (revision 1) opened in the last 10 s, so tapping it twice, or a reload, never piles up empty drafts, and two tabs opened apart are two drafts (review round 2). New drafts keep the edition's cover by default (15-01's box starts checked).
- **Assumption (owner absent): a description saved before 14-02's contact guard** blocks nothing until it is edited (the copy's saved text, unchanged, is not re-judged).
- **Assumption (owner absent): a price, year or page count typed in letters is kept as typed** (`priceText`…, review round 2), named as an error and blocking « Publier »; the conflict sentence is a toast; on a phone the preview sits in step 4; « Retirer de la vente » keeps the studio open on the copy, now to put back.
- **Known limit:** leaving the page while a save is on its way: the last change leaves after that save answers (review round 1 P1), which a page really closing (`pagehide`) may not live to send; the next visit shows the last revision. An in-app link sends what waits with keepalive; offline or after a failed save it asks first (review round 2 P1). The draft is created by the GET of `/seller/books/new` (a page, not a link prefetched: no `loading.tsx` there).
- **A suspended shop writes no draft (integration with 10-03, 14/12).** Saves and deletes go through `ownUnsuspendedShop` (`shops/own-shop.ts`, beside `ownApprovedShop`, same `shopSuspended` 403 and `FOR SHARE` lock): a shop asked for changes keeps its typing, a suspended one writes nothing; reads stay open. In the studio a 403 save stops the saver (`stop: "refused"`) instead of failing on every pause in typing. The studio says the suspension with 10-03's own band (`SuspendedNotice`, since when and the owner's reason): read by the page at opening, or by the browser (`GET /v1/seller/store/suspension`) when a write is refused; the sentence « doit être validée » stays for a shop not approved.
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

## Review findings

### Round 1 — FAIL (full story diff; 2 P1)
- [x] P1 apps/web/lib/draft-autosave.ts:86-89,143-149 + listing-studio.tsx:124-128 — a change typed during an in-flight save: `flush(true)` sends a stale revision, gets 409, shows a false « modifié ailleurs » toast, leaves `pending` unsent behind « Enregistré » (lost if the OS kills the hidden tab) — fix: chain the keepalive after `inFlight` with the new revision; conflict branch re-arms (saving state + timer); no toast for a 409 on a revision this saver produced; fake-timer test. — done: `flush(true)` waits for the save on its way, then sends from the revision it gave, and the next send (whoever starts it) goes with keepalive; a 409 on a revision the saver already holds is its own (no toast); the conflict branch says « Enregistrement… » and re-arms its timer. Tests: `draft-autosave.test.ts` « a change typed during a slow save… » (failed before: false conflict) and « a 409 on a revision this saver produced… ».
- [x] P1 tasks.md:41,55 — criterion 15 (browser check 390/1440) not done — fix: copy of the dev DB into binah11_browser migrated with this branch, an EXISTING seller account (e.g. test.seller.0703) with a scratch password set in the copy only (never create an account), `binah-heavy binah-serve` + cdt: draft → type → leave → resume from « À compléter », publish a change on a published copy, the indicator's 4 states, missing-list links; record in `## Result`. — done 13/12: recorded in tasks.md `## Result` (both widths, fr/en, resume, the change published, the 4 states, missing-list links; a hydration error found and fixed).
- [x] P2 listing-form.test.tsx:160,217,230,276 + my-books.test.tsx:274,343 (at 9aaf45b) — regression tests deleted, not ported (listbox keyboard, « C'est ce livre », « Effacer », hint drop, price hint aria-describedby, kept language under its field) — fix: port each into listing-studio.test.tsx. — done: ported into `listing-studio.test.tsx` › « the studio keeps the old forms' rules »: listbox keyboard, « Effacer », ISBN of another book + « C'est ce livre », price hint `aria-describedby`, `BOOK_SHARED` language under its field; the hint drop was already in « a step change saves at once ».
- [x] P3 seller-drafts-server.ts:21-26 — 429/5xx on POST drafts → 500 page — fix: DraftUnavailable kind. — done: 429 and 5xx give `{ kind: "unavailable" }`, said by `DraftUnavailable` (studio.unavailable, fr/en).
- [x] P3 listing-studio.tsx:101,138-142 — lint warnings — fix: comment the false positive; move focus into goTo with rAF. — done: the ref read is commented as a false positive (`oxlint-disable-next-line react/refs`); focus moves in `goTo` on the next frame, `focusTarget` and its effect removed; oxlint clean.
- [~] P3 plan.md:36 — invalid price/year typed is lost on reload (spec: never dropped) — fix: keep raw text in the draft. — set aside: keeping raw text needs a new draft field through the API, DTO and OpenAPI for input that the price and year fields already flag while typing (the text stays on screen with its error until the page closes). Kept as `Assumption (owner absent)`, listed for the owner.
- [x] P3 drafts.e2e-spec.ts:300-313 — criterion 8 checks reservedQuantity, not the earlier order line's price — fix: assert the price. — done: the criterion 8 e2e places a PAID order on the copy at 2 500 F and checks its line keeps 2 500 F after the change to 2 800 F.
- [x] P3 studio/[draftId]/page.tsx:15 — metadata title always titleNew — fix: change title for a change. — done: `generateMetadata` reads the draft (one read per request through `cache`) and says « Modifier le livre » for a change.
- [x] P3 seller-drafts-server.ts:47 — failed GET /drafts hides « À compléter » silently — fix: an error state. — done: `getDrafts` gives `null` on failure; « Mes livres » says « Vos brouillons n'ont pas pu être chargés… » (`drafts-failed`), never « none ».

### Round 2 — FAIL (full diff, blind then round 1; 1 P1)
- [x] P1 apps/web/components/seller/studio/listing-studio.tsx:122-136 — in-app navigation (breadcrumb, shell nav) drops what is pending: cleanup only `dispose()`s; offline/failed changes thrown away without warning — fix: `void saver.flush(true)` before dispose (dispose must not cancel it); leave guard (use-leave-guard pattern) while dirty and offline/failed; test: change then unmount → one keepalive PATCH. — Fixed: `DraftSaver.close()` on unmount sends what waits with keepalive (after a save on its way) and arms nothing after; `dispose()` (publish, discard, delete) blocks it, `revive()` on a failed discard or a remount; offline or failed, an in-app link opens « Vos derniers changements ne sont pas enregistrés » (Rester / Quitter quand même). Tests: studio unmount → one keepalive PATCH, offline link asks first (both red before), saver close/dispose.
- [x] P3 apps/web/lib/draft-autosave.ts:147 + draft-autosave.test.ts:174-186 — own-409 branch is dead code, test title lies; the real case is a lost-response save — fix: track the revision a lost-response save may have produced and test that, or drop the branch and rename the test. — Fixed: an offline outcome remembers the revision it may have written (`maybeWritten`); a 409 naming it is the saver's own save, resent without a conflict. Old test renamed to what it proves (a real conflict); new test for the lost answer.
- [x] P3 listing-studio.tsx:110,384-388 + listing-photos.tsx:104-113 — a conflict remounts photos from the other device, overwriting the unsent photo change and killing uploads in progress — fix: seed `initial` from applyPatch(other, unsent).photos; no remount while photosBusy. — Fixed: no remount when the unsent change holds photos or an upload runs (`photosBusyRef`), and `valuesRef` is set in `onConflict` so the photos' mount report compares against the merged values. Test (red before): the seller's photo, resent slowly on the other device's revision, is the one saved.
- [x] P3 drafts.service.ts:113-122 — two « Ajouter un livre » tabs share one untouched draft — fix: reuse only within a few seconds, or keep the draft id per tab. — Fixed: an untouched draft is reused only within `DRAFT_REUSE_MS` (10 s: a double tap, a reload); e2e: one backdated a minute gets a new draft.
- [x] P3 plan.md:36 — round 1 P3-3 set aside: price/year typed with letters lost on reload — fix: keep raw text (priceText/yearText) in the jsonb, flagged by draftFieldErrors. — Fixed: `priceText`, `publishedYearText`, `pagesText` kept in the draft (DTO + jsonb, never in the create body), named `isInt` by `draftFieldErrors`, read back as typed by the studio; a price in letters is INVALID_FIELDS, not PRICE. OpenAPI regenerated; e2e + web tests.
- [x] P3 drafts-panel.tsx:44 — suppressHydrationWarning leaves stale « il y a N s » for a minute — fix: render the relative time after mount. — Fixed: written once hydrated (`useSyncExternalStore`), a blank line of the same height before; `suppressHydrationWarning` gone.

### Round 3 — PASS (tests/spec; 0 P1)
- [x] P2 apps/web/lib/draft-autosave.ts:178-185 — offline save (maybeWritten R+1), another device saves R+1, retry gets 409 R+1 and treats it as its own: no UI refresh, the studio shows stale fields and « Publier » publishes content the seller never saw — fix: in the « own » branch still apply the server draft to the UI without toast (or decide « own » only when the conflict draft holds every field of the lost patch); test: offline save → other revision → retry → UI shows the other device's field
- [x] P2 criterion 15 for round-2 changes not browser-checked — leave dialog (Rester / Quitter quand même) and keepalive PATCH on a real Next soft navigation, at 390 and 1440 px
- [x] P3 apps/api/src/listings/drafts/drafts.controller.ts:61-68 — `POST listings/:id/draft` lacks `@PerUserLimit('perUserListing')` (spec: creating a draft counts) — fix + e2e
- [x] P3 draft-autosave.ts:67-71 + listing-studio.tsx:147 — « Enregistré » shown during the 800 ms debounce; offline leave within it is not guarded — fix: show « Enregistrement… » as soon as a change is pending, or guard on `dirty && !navigator.onLine`
- [x] P3 apps/web/components/copy-fields.tsx:85-97 — price input has no maxLength (paste > STORED_TEXT_MAX → stuck 400) — fix: maxLength ~32
- [x] P3 apps/api/test/drafts.e2e-spec.ts:207-211 — assert publish answers 409 DRAFT_INCOMPLETE with priceText/publishedYearText invalid (new copy and change)
- [x] P3 save-indicator.tsx:25 — `<output>` live region re-announces « il y a N s » every 5 s — fix: keep the relative time outside the live region
- [x] P3 tasks.md `## Result` — stale « Remaining risks » (raw typed numbers, suppressHydrationWarning) — fix: update
- [~] P3 drafts.service.ts:316 (low confidence) — `bookChanged` compares with current catalogue values, not the draft's opening snapshot — fix: compare against a snapshot taken when the draft opens, or record why harmless

Round 3 fixes (fixer, 13/12): the saver's « own 409 » branch now calls `onRefresh`: the current draft is shown with the seller's unsent changes, no sentence (studio and saver tests fail on the old code); `POST listings/:id/draft` counts in `perUserListing` (e2e: 30 × 404 then 429); a change waiting its 800 ms says « Enregistrement… » at once (said once), and offline a link asks before it leaves (`useSyncExternalStore` on online/offline, as the shell's offline notice); the price input `maxLength={32}`; screen readers hear « Enregistré » once, the moving « il y a N s » is `aria-hidden`; publish refused with `DRAFT_INCOMPLETE` for letters in price (new copy) and year (change), tested; tasks.md Result corrected. `[~]` `bookChanged` against the current catalogue: when another shop filled a null field meanwhile, the book is sent again with the draft's own values; null fields are dropped and the edition hint resolves to the same edition, so the copy keeps its book. A snapshot at opening would need a new column for a case that changes nothing: not done.

### Intégration develop (14/12)

- [x] P1 apps/api/src/listings/drafts/drafts.service.ts — after the refusion with develop (10-03 landed), a SUSPENDED shop could still save and delete its drafts: `save` and `remove` used `ownShop` (any status), against 10-03's rule that a suspended shop writes nothing — fix: new guard `ownUnsuspendedShop` in `shops/own-shop.ts` (403 `SHOP_NOT_APPROVED` with the suspension's words, row `FOR SHARE`), used by `save` and `remove`; create and publish were already on `ownApprovedShop`. A shop asked for changes still saves (existing e2e kept). E2e `integration with 10-03: a suspended shop writes no draft…` red (save 200) then green, drafts e2e 17/17 on the private DB. Web: `saveDraft` maps a 403 to `stop: "refused"`, the studio says `errors.SHOP_NOT_APPROVED` and sends nothing more (typing, « Réessayer », back online); autosave test red then green.
- [x] P3 apps/web/components/seller/studio/listing-studio.tsx — a suspended shop read « Votre boutique doit être validée… », not that it is suspended — fix: the studio page passes `getMySuspension`, and a write refused with SHOP_NOT_APPROVED (save stopped, publish, a book pick) reads the suspension (`readMySuspension` in `lib/shops-client.ts`); either way 10-03's `SuspendedNotice` shows since when and why, in fr and en (`storefront.suspended` added to the `listingForm` segment). Studio tests red (no band) then green: at opening (fr), and suspended while typing (en: one save, then the band, no « must be approved »).
