# Tasks — Story 15-06

## Status: done

## Pre-Implementation

- [x] 15-01, 15-02 and 15-03 landed on `develop`; 15-05 not awaited (Assumption in `plan.md`)
- [x] Read `spec.md`, `plan.md`, the epic index (owner decisions 7 and 10)

## Implementation

- [x] Migration `listing_draft` with rollback and its test
- [x] `missingFor` and the draft service: create, open for a copy, save with revision, discard (red tests first)
- [x] Publish in one transaction through the create and update paths, reservation rule (red tests first)
- [x] Limits, error codes, photo cleanup keeping draft uploads
- [x] Web studio: steps, step bar and list, live preview, `DraftSaver` autosave, indicator, missing list
- [x] Entry points and redirects; remove `ListingForm` and `ListingEditor`
- [x] « Mes livres »: « À compléter », « Modifications non publiées », filter
- [x] Messages fr/en, `docs/product/business-rules.md` (P7)

## Validation

- [ ] Commands of `plan.md` green, through `heavy ai-flow verify --story`

## Acceptance Traceability

1. `apps/api/test/drafts.e2e-spec.ts::criterion 1: « Ajouter un livre » makes an empty draft; a title typed is found again in « À compléter » with what is missing` · `apps/web/__tests__/my-books.test.tsx::criterion 6: « À compléter » lists each new copy's draft, « Sans titre », what it misses, « Reprendre »; counted in « Brouillons »`
2. `apps/web/__tests__/draft-autosave.test.ts::criterion 2: one save leaves 800 ms after the last keystroke, not one per keystroke` · `apps/web/__tests__/listing-studio.test.tsx::criterion 2: one save 800 ms after the last keystroke, the indicator « Enregistrement… » then « Enregistré »` · `apps/web/__tests__/listing-studio.test.tsx::criterion 2: a failed save says « Échec de l'enregistrement — Réessayer », and « Réessayer » sends the changes`
3. `apps/api/test/drafts.e2e-spec.ts::criterion 3: half filled is saved; a 300-character title is kept with its length error` · `apps/api/src/listings/drafts/draft-rules.spec.ts::an empty draft lacks its title, author, condition, price and pictures, in that order`
4. `apps/api/test/drafts.e2e-spec.ts::criterion 4: a phone number in the description is kept, named, and blocks publishing` · `apps/web/__tests__/listing-studio.test.tsx::criterion 4: the API's errors stay under their fields; a contact detail says the 14-02 sentence`
5. `apps/api/test/drafts.e2e-spec.ts::criterion 5: pictures between 1 and 6, a kept FOUND cover counting as one` · `apps/api/src/listings/drafts/draft-rules.spec.ts::pictures: between 1 and 6, a kept FOUND cover counting as one (15-01)` · `apps/web/__tests__/listing-photos.test.tsx::a cover found: the box, checked; the cover alone is enough to publish; unchecked: a picture is missing again`
6. `apps/api/test/drafts.e2e-spec.ts::criterion 6: a complete draft publishes a new copy with the create rules; the draft is gone and readers find it` · `apps/web/__tests__/listing-studio.test.tsx::criterion 5: the missing list links to its fields; « Publier » waits until it is empty, then publishes and leaves`
7. `apps/api/test/drafts.e2e-spec.ts::criterion 7: a published copy's change waits for « Publier les modifications »; « Abandonner » leaves it untouched` · `apps/web/__tests__/listing-studio.test.tsx::criterion 7: a change of a published copy: « Publier les modifications », « Abandonner les modifications » asks first; the quantity is only read` · `apps/web/__tests__/my-books.test.tsx::criterion 7: a published copy with unpublished changes says so on its row, with « Reprendre »; it stays out of « À compléter »`
8. `apps/api/test/drafts.e2e-spec.ts::criterion 8: another edition is refused while the copy is held; a price change is published`
9. `apps/api/test/drafts.e2e-spec.ts::criterion 9: a save from an old revision is 409 DRAFT_CHANGED with the current draft` · `apps/web/__tests__/listing-studio.test.tsx::criterion 9: another device's save: the current draft is shown, the seller's unsent change kept and sent on it, the sentence said`
10. `apps/api/test/drafts.e2e-spec.ts::criterion 10: another shop's draft is 404 on every route; signed out 401; a reader 403`
11. `apps/api/test/drafts.e2e-spec.ts::criterion 11: 100 open drafts at most; the 121st save in a minute is 429`
12. `apps/api/test/drafts.e2e-spec.ts::criterion 12: the daily cleanup keeps an upload a draft holds; deleting the draft destroys it`
13. `apps/api/test/drafts.e2e-spec.ts::criterion 13: an old DRAFT listing opens filled; publishing it publishes the listing and keeps its id`
14. `apps/web/__tests__/listing-studio.test.tsx::four steps, the same for a new copy and a change; one shown at a time, each reachable at any time` · `apps/web/__tests__/client-messages.test.ts::a new component that calls validationText is named here, with its segment` · `scripts/check-native-elements.mjs` and `scripts/check-messages.mjs` in `pnpm lint`
15. Browser check (cdt), recorded in `## Result`.

## Human to-do

- [ ] (later) None required to ship. Optional: look at the studio on a real phone (keyboard over the step bar) once deployed.
- [ ] (later) DROP DATABASE binah11_browser (private copy of the dev DB migrated with this branch, for the browser check only; the run does not drop databases).

## Result

- **What changed.**
  - API: `ListingDraft` (migration and rollback), `/v1/seller/drafts`. It saves as typed, with a revision, missing codes, publish in one transaction, discard, opening an existing copy, `LISTING_RESERVED`, limits, and cleanup that keeps draft uploads.
  - Web: one four-step studio at `/seller/studio/[draftId]` with `DraftSaver` autosave and a save indicator. « Mes livres » shows « À compléter » and « Modifications non publiées ». `ListingForm` and `ListingEditor` were removed and their tests ported. Business rule P7 was added.
- **Verify** green on 13/12 (`.coding-flow/runs/2026-12-13T17-44-54-820Z-verify.json`): typecheck, test, lint, lint:deps.
  - Coverage mode is test-file: 51 test files strengthened.
  - An earlier run failed only on lint:deps. The drafts e2e imported `drafts.service` and the image client directly. It now goes through `listings/public`, and its fake image client is allowed like the photos e2e.
- **Browser check (criterion 15), 13/12, after review round 1:** `cdt` in the agents' browser, servers through `binah-heavy binah-serve` (stopped right after), the API on `binah11_browser`, a private copy of the dev DB migrated with this branch (the dev DB was not migrated). Existing account `test.seller.0703@binah.local` (L’Escale), with a scratch password set in the copy only; no account created.
  - 390 px, fr: « Ajouter un livre » opens `/fr/seller/studio/{id}`; typing a title saves (PATCH 200); leaving for « Mes livres » shows « À compléter 1 » with the title, « Manque : … » and « Reprendre », which reopens the draft with its text.
  - The indicator's four states: « Enregistrement… », « Enregistré il y a N secondes », « Hors ligne : vos changements seront envoyés » (network offline, then sent once back online), and « Saving failed » with « Try again » (a 500 forced on the save in the page, en); each state returned to « Saved » afterwards.
  - Step 4 missing list (fr): « L'état de l'exemplaire », « Le prix », « Entre 1 et 6 photos… »; « Le prix » goes to step 2 and focuses the price field.
  - 1440 px, en: `/en/seller/books/{id}` opens the change studio titled « Edit the book » (review P3); price 2 500 → 2 700, « Publish the changes »: the copy is PUBLISHED at 2 700, its draft is gone, and the page is back on « My books ». The seeded copies have only an old `photoUrl` and no `ListingPhoto`, so « Publish the changes » stays disabled for them. The pre-15-06 update path refused them too (`checkPictures`). For the check, one photo row was added to that copy in `binah11_browser` only.
  - Found and fixed: a hydration error on « Mes livres ». The draft row's « Enregistré il y a N secondes » differed between server and client, so it was first given `suppressHydrationWarning`; review round 2 replaced that: the time is written only once hydrated, a blank line of the same height before (`drafts-panel.tsx`). After reload, there are no hydration errors and nothing overflows at 390 px.
  - Seen, not this story: on a phone, the floating « Confirmez votre adresse email » reminder (`confirm-email-notice.tsx`) covers the studio's « Suivant » until it is dismissed. Under touch emulation, `cdt click` landed about 40 px below the button (a tooling offset), so the steps were driven by script clicks.
- **Browser check after review round 3 (criterion 15, round 2 and 3 changes), 13/12:** `cdt` in the agents' browser, servers through `binah-heavy binah-serve` (stopped right after), API on `binah11_browser` (private copy; the scratch password of `test.seller.0703@binah.local` reset in that copy only; no account created).
  - 1440 px, fr: network set offline, « Auteur » typed, « Mes livres » clicked → the AlertDialog « Vos derniers changements ne sont pas enregistrés » (Rester / Quitter quand même); « Rester » kept the studio, back online the change left (PATCH 200) and the indicator read « Enregistré il y a 3 secondes » (screen readers get the sr-only « Enregistré »). Online, « Auteur » typed then « Mes livres » clicked at once: the PATCH with the change left as the page went (200, `{"book":{"author":"Mongo Beti"}}`), then « Mes livres » opened, no dialog.
  - 390 px, en: offline, the same dialog as a bottom drawer (« Your latest changes are not saved », Stay / Leave anyway), no horizontal overflow (390/390); online, the leave-by-link save went (PATCH 200, « Ferdinand Oyono ») and « My books » opened. No console error besides the expected `ERR_INTERNET_DISCONNECTED` while offline. The keepalive flag itself is not shown by the network panel; it is proven by the studio test (unmount → one PATCH with `keepalive: true`).
- **Remaining risks.**
  - Leaving the page while a save is in flight: the last change leaves after that save answers (review round 1 P1). A page that really closes may not live to send it; the next visit shows the last saved revision.
  - Price, year and pages typed as letters are kept as typed since review round 2 (`priceText`, `publishedYearText`, `pagesText`), each an error that blocks « Publier » (API refuses with 409 `DRAFT_INCOMPLETE`, tested in round 3).
  - Under load, one hook run of the studio tests failed once and passed on retry; the waits on the 800 ms autosave were raised to 5 s.
