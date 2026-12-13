# Plan — Story 15-02

## Implementation Context

- Execution mode: STANDARD — a migration, a seller write rule, and the photo every card reads. TDD for the choice rules (one main photo, fallback on removal, kept on reorder) and the 400.
- Targets:
  - **Migration `listing_photo_main`:**
    - `ListingPhoto.isMain boolean NOT NULL DEFAULT false`;
    - partial unique index `ListingPhoto_one_main` on `(listingId) WHERE "isMain"`;
    - rollback file and its test.
  - **API, `listings`:**
    - `seller-listings.dto.ts` / `.service.ts:119-139` (create);
    - `my-listings.service.ts:160-172, 320-339` (`replacePhotos` returns the main URL by the new rule);
    - `MyListingPhotoDto.isMain`;
    - error code `MAIN_PHOTO_NOT_IN_PHOTOS`.
  - **API, `catalog`:** `in-stock-copies.ts:297-302` `offerPhotos` ordered `isMain DESC, position`; DTO descriptions.
  - **Web:** `components/seller/listing-photos.tsx` (state `main`, the toggle and the badge), `listing-editor.tsx`, `listing-form.tsx`, `listing-preview.tsx`, `book-row.tsx`; messages `listingPhotos.main*` fr/en.

## Decisions

- **`PHOTOS_MAX = 6` stays** (owner, 13/12), the kept cover included (15-01 carries that count). The book page offer's gallery is drawn for 1 picture as for 6: no thumbnail strip with one, opens on the main photo with several.

- **An `isMain` flag rather than « position 0 is main »**, as the owner asked: « à défaut la première photo » means the choice and the order are two things. A seller can keep their order and still pick the main photo. The database enforces one main photo per copy with a partial unique index.
- **`Listing.photoUrl` stays the one column readers' queries use**, now meaning « the main photo, else the first ». No summary, trigger or card query changes, and story 15-01's card rule (cover, else the cheapest copy's main photo) reads it as is.
- **Removing the main photo clears the choice**, never promotes another photo to main. The first photo is the fallback by rule, so a later reorder still follows the seller's order.
- **Assumption (owner absent): `mainUploadId` on edit.** Sent with `photoUploadIds`, it must be one of them. Sent alone, it must be one of the copy's current photos. `null` clears the choice. Left out, the current choice stays while its photo stays. The check runs before any photo is written, so a refusal changes nothing.
- **Assumption (owner absent): the seller's control is a shadcn `Toggle` « Photo principale » on each ready photo.** Pressing it again clears the choice. The « Principale » `Badge` (glass) sits on the chosen photo, or muted on the first photo when there is no choice. One `aria-label` per photo: « Photo principale : photo n ».
- **Assumption (owner absent): the phone drawer shows the main photo large (max 320 px), then the others in a horizontal `ScrollArea` strip.** The desktop stand keeps its large photo and puts its thumbnail row in a horizontal `ScrollArea`. With one photo there is no strip, count or button.

## Test Plan

- API unit tests: the main-photo choice in `replacePhotos` (kept, cleared, reorder).
- API e2e:
  - create with and without a main photo;
  - edit: remove the main photo, reorder, wrong id → 400;
  - book page offer order;
  - the search card photo;
  - the unique index (two mains refused);
  - a copy from before the migration.
- Migration test: up, rollback, up.
- Web Vitest: `listing-photos` (choose, badge, fallback badge, remove), preview and row, fr and en.
- Browser check (cdt, 390 and 1440 px).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | chosen main shows first everywhere | `apps/api/test/listing-photos.e2e-spec.ts::chosen on create: main everywhere, first in the offer, on the search card`; `apps/web/__tests__/listing-photos.test.tsx::the chosen main photo is sent and shown in the preview (story 15-02)`; `apps/web/__tests__/my-books.test.tsx::the row shows the chosen main photo, else the first` |
| 2 | one main per copy (index) | `apps/api/test/listing-photos.e2e-spec.ts::at most one main photo per copy, in the database`; `apps/api/test/migrations/listing-photo-main.e2e-spec.ts::existing photos get no main one; one main per copy; the rollback puts photoUrl back to the first photo; it applies again` |
| 3 | main not among photos → 400 | `apps/api/test/listing-photos.e2e-spec.ts::a main photo not among the photos: 400 MAIN_PHOTO_NOT_IN_PHOTOS, nothing changes`; `apps/api/src/listings/listing-photos.spec.ts::a chosen photo not among them: 400 MAIN_PHOTO_NOT_IN_PHOTOS` |
| 4 | main removed → fallback | `apps/api/test/listing-photos.e2e-spec.ts::on edit: kept on reorder, cleared when its photo is removed, chosen or cleared alone`; `apps/web/__tests__/listing-photos.test.tsx::one at a time; moving photos keeps it; removing it falls back to the first` |
| 5 | reorder keeps main | `apps/api/test/listing-photos.e2e-spec.ts::on edit: kept on reorder, cleared when its photo is removed, chosen or cleared alone`; `apps/api/src/listings/listing-photos.spec.ts::left out: the current choice stays while its photo stays, cleared once removed, never handed to another` |
| 6 | older copies unchanged | `apps/api/test/listing-photos.e2e-spec.ts::a copy from before the story: its first photo is its main photo, nothing changes` |
| 7 | gallery with 1, 2 and 6 pictures | `apps/web/__tests__/copy-photos.test.tsx::1 picture: shown large, no count, no thumbnail row`; `apps/web/__tests__/copy-photos.test.tsx::%i pictures: opens on the main photo, the others as thumbnails in a scroll area` |
| 8 | browser check | `tasks.md` § Result, browser check (cdt, 390 and 1440 px) |

## Review findings

### Round 1 — FAIL (schema, authorization, UI; 1 P1)
- [x] P1 apps/api/prisma/schema.prisma:279-282 — the partial unique index ListingPhoto_one_main is missing from the schema (yet partialIndexes is enabled): `migrate diff` proposes `DROP INDEX "ListingPhoto_one_main"`, the next migration would lose it — fix: `@@unique([listingId], map: "ListingPhoto_one_main", where: raw("\"isMain\""))`, correct the comment, empty `migrate diff`, client regenerated; regression test: `migrate diff` empty (or check that the index exists after migrate) — done: `@@unique([listingId], map: "ListingPhoto_one_main", where: raw("\"isMain\""))`, `migrate diff` against binah8_test « empty migration »; test `listing-photo-main.e2e-spec.ts` « schema.prisma declares ListingPhoto_one_main » (red on the previous schema)
- [x] P3 apps/api/test/listing-photos.e2e-spec.ts:484-512 — no test with another shop's upload or another copy's — fix: two cases → 400 MAIN_PHOTO_NOT_IN_PHOTOS — done: « another shop's photo, or another copy's » (create + edit, nothing moves)
- [x] P3 apps/web/components/seller/listing-photos.tsx ~163-165 — fallback badge on a photo not ready — fix: first `ready` photo — done, web test « photo 1 failed » (red before)
- [x] P3 listing-photos.tsx:239 — bg-surface/90 fights glass-panel (reduced-transparency fallback) — fix: remove it, outline variant or class order — done: `glass-panel` on a wrapper, the Toggle transparent inside (solid fallback kept)
- [x] P3 accessibility — « radio-like » toggles not grouped — fix: shadcn ToggleGroup type="single" or role="group" with a label — done differently: each toggle `aria-describedby` the hint « Choisissez la photo que les lecteurs verront en premier. » (tested). ToggleGroup would turn them into radios in a flex row and cannot span the list's tiles
- [x] P3 copy-photos.tsx CopyPhotoList — thumbnails can't be opened on a phone — fix: tap to swap with the large one (or note as deliberate) — done: thumbnails are buttons « Voir la photo n sur total », tested
- [x] P3 spec/plan — risk not stated — fix: STANDARD — the plan already said it, in backticks that `storyRisk` does not read; line rewritten, DOGFOODING row added

### Round 2 — PASS (full diff; 0 P1)
- [x] P3 apps/web/app/[locale]/(reader)/books/[slug]/copy-photos.tsx:90,111 — focus lost (document.body) when a phone thumbnail is tapped — fix: keep every photo in the strip with aria-pressed (like CopyStand), or focus the large image (tabIndex -1); test activeElement ≠ body
- [x] P3 apps/web/components/seller/listing-photos.tsx:174 — the « Choisissez la photo… » hint shows when photos are unavailable — fix: render it in the `available` branch
