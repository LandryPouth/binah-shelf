# Plan — Story 15-02

## Implementation Context

- Execution mode: `STANDARD`: a migration, a seller write rule, and the photo every card reads. TDD for the choice rules (one main photo, fallback on removal, kept on reorder) and the 400.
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
| 1 | chosen main shows first everywhere | |
| 2 | one main per copy (index) | |
| 3 | main not among photos → 400 | |
| 4 | main removed → fallback | |
| 5 | reorder keeps main | |
| 6 | older copies unchanged | |
| 7 | gallery with 1, 2 and 6 pictures | |
| 8 | browser check | |
