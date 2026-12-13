# Tasks — Story 15-02

## Status: done

## Pre-Implementation

- [x] Epic 12 landed on `develop`
- [x] Read `spec.md`, `plan.md`, the epic index (owner decisions 5 and 6)

## Implementation

- [x] Migration `listing_photo_main` (partial unique index) with rollback and its test
- [x] Create and edit: `mainUploadId`, `photoUrl` = main else first, cleared on removal (red tests first)
- [x] `offerPhotos` main first; DTO descriptions; `MyListingPhotoDto.isMain`
- [x] Web: the choice and badges in `listing-photos.tsx`, preview, « Mes livres » row
- [x] Book page gallery: 1 picture large with no strip, several open on the main photo (web test at 1, 2, 6)
- [x] Messages fr/en, error code `MAIN_PHOTO_NOT_IN_PHOTOS`

## Validation

- [x] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

- [ ] (before: later) Drop the private browser database `binah8_browser` (a copy of the dev DB with this story's migration, used only for the browser check; the guard refuses `DROP DATABASE` from the run). Undo: none needed, it is a throwaway copy.
- [ ] (before: later) Three real test photos uploaded to the dev Cloudinary during the browser check are attached only to that throwaway copy: `binah-shelf/listings/26c19f8e-a6df-4ec2-a205-f3df01f71e7c`, `…/e173803d-6a95-4a42-93ea-51a0bbd261fa`, `…/7fa75eb4-fcc2-48fb-81ad-db15d1c44d02`. Delete them with `cld` if wanted (dev account only).

## Result

- **API.** `ListingPhoto.isMain` is guarded by the partial unique index `ListingPhoto_one_main`, with a rollback and its migration test. `mainUploadId` is accepted on create and edit; a main photo not among the photos is refused with 400 `MAIN_PHOTO_NOT_IN_PHOTOS`, checked before any write. `Listing.photoUrl` is the main photo, else the first. Removing the main photo clears the choice, and reordering keeps it. `offerPhotos` returns `isMain DESC, position`. `MyListingPhotoDto.isMain` is added and the OpenAPI client regenerated.
- **Web.** Each ready photo in « Vendre » and « Mes livres » has a « Photo principale » toggle and a « Principale » badge, muted on the fallback first photo. The preview and the « Mes livres » row show the main photo. On the book page, one photo is shown alone; 2 to 6 photos open on the main one with thumbnails in a horizontal `ScrollArea`; the phone drawer shows the main photo large, then the others in a strip. Messages are in fr and en.
- **Verify (13/12).** The first run went red: one old 04-06 e2e expected the exact photo shape without `isMain`. It now includes `isMain: false` (1e4b2d7). The second run is green: typecheck, test, lint and lint:deps, coverage at `evidence` level, evidence in `.coding-flow/runs/2026-12-13T04-39-41-905Z-verify.json`.
- **Targeted tests.** API e2e on the private DB `binah8_test`: 7 « main photo » tests plus the migration test. API unit: `listing-photos.spec.ts`, 5 tests. Web: `listing-photos` 23, `copy-photos` 7, `my-books` 19, `book-page`, `listing-form` and `client-messages` all green.
- **Browser check (13/12, `cdt`, agents' Chrome, host `e1502.localhost` to keep cookies apart from other runs).** Servers ran through `binah-heavy binah-serve`, then stopped. The API pointed at `binah8_browser`, a private copy of the dev DB with this migration, so the dev DB was not migrated. Seller: the existing `test.seller.0703@binah.local` (L’Escale), with a scratch password set in that copy only. Three of its copies got 6, 2 and 1 photos (Cloudinary derivations of an existing asset, inserted in the copy).
  - **Book page, 1440 px.** 6 photos with photo 3 as main: opens on photo 3, « 1/6 », six thumbnails with the main one `aria-pressed`, `data-slot=scroll-area`, no horizontal overflow. 2 photos: « 1/2 », two thumbnails. 1 photo: no count, no thumbnails, no button.
  - **Book page, 390 px drawer.** 6 photos: the main one large (320 px), then a strip of the 5 others. 2 photos: main large, 1 thumbnail. 1 photo: main alone, no strip.
  - **« Mes livres » edit view, 1440 px.** Opens with the badge and pressed toggle on photo 3. Choosing photo 1 moves the badge and the preview to it; « Enregistrer » returns PATCH 200, and in the DB photo 1 has `isMain` and `photoUrl` is photo 1. Removing photo 1 puts the muted badge on the new first photo; after saving, no photo has `isMain` and `photoUrl` is the new first photo. The « Mes livres » row shows that photo.
  - **Search card.** Choosing photo 2 on the 2-photo copy makes the « pauvre christ » search card show photo 2.
  - **Edit view, 390 px.** Badge and pressed toggle on photo 2, no overflow.
  - **« Vendre », 390 px.** Two generated photos were uploaded to Cloudinary. One confirm returned a transient 503 `IMAGES_UNAVAILABLE`; « Réessayer » fixed it. The muted badge sat on photo 1; choosing photo 2 then « Publier sur ma vitrine » returned POST 201, and in the DB photo 2 has `isMain` and `photoUrl`.
  - **Fix found by the check.** The unpressed toggle was nearly invisible over dark photos: the Toggle's `bg-transparent` beat `glass-panel`. It now uses `bg-surface/90` (commit fc7fd48).
  - **Noise.** Two derived thumbnails were slow to come from Cloudinary on first request. At 390 px a pointer click on « Publier » hit the fixed bottom bar (harness artifact, as in 04-03 and 04-04), so it was clicked from the page.
- **Review.** Round 1 FAIL (1 P1: the partial unique index missing from the Prisma schema), fixed in 064befe. Round 2 PASS with 2 P3, fixed in 0e4327e: on a phone, a tapped thumbnail hands focus to the large photo (`tabIndex -1`) instead of the page body, and the « Photo principale » hint shows only when photos can be added. Each has a web test.
- **Final verify (13/12, private DB `binah8_test`).** Green: typecheck, test, lint, lint:deps; evidence in `.coding-flow/runs/2026-12-13T15-16-51-325Z-verify.json`.
