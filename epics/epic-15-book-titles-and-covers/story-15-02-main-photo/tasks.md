# Tasks — Story 15-02

## Status: planned

## Pre-Implementation

- [ ] Epic 12 landed on `develop`
- [ ] Read `spec.md`, `plan.md`, the epic index (owner decisions 5 and 6)

## Implementation

- [ ] Migration `listing_photo_main` (partial unique index) with rollback and its test
- [ ] Create and edit: `mainUploadId`, `photoUrl` = main else first, cleared on removal (red tests first)
- [ ] `offerPhotos` main first; DTO descriptions; `MyListingPhotoDto.isMain`
- [ ] Web: the choice and badges in `listing-photos.tsx`, preview, « Mes livres » row
- [ ] Book page gallery: 1 picture large with no strip, several open on the main photo (web test at 1, 2, 6)
- [ ] Messages fr/en, error code `MAIN_PHOTO_NOT_IN_PHOTOS`

## Validation

- [ ] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

## Result
