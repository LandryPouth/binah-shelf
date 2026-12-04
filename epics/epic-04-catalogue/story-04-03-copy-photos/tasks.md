# Tasks — Story 04-03

## Status

in-progress

## Pre-Implementation

- [x] Stories 04-01 and 04-02 landed on the epic branch; otherwise stop
- [x] The five Cloudinary variables in this worktree's `apps/api/.env` (the orchestrator sets them); never committed
- [x] NEEDS RESEARCH items of `plan.md` answered with `ctx7`, recorded in Decisions
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Unit: signer and verifier vectors, delivery URL builder
- [x] Failing e2e with the fake client: criteria 1–4, 6–9
- [x] Migration (`PhotoUpload`, `ListingPhoto`), `common/images`, upload and confirm routes, attach on create, `PHOTO_REQUIRED`, cleanup cron
- [x] Book page photos; web photo section (slots, reorder, client checks, camera); OpenAPI regenerated

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [~] `cdt` at 390 px and 1440 px (not run: the permission guard refused starting the dev servers); `cdt android` real upload on a throttled network, then emulator closed (`cdt android stop`, `cdt android kill-emulator`)
- [x] `cld` shows the uploaded assets under `binah-shelf/listings`; test assets removed

## Human to-do

- [ ] (before: deploy) Move the app to its own Cloudinary account (keys, folder `binah-shelf/listings`, preset `binah_shelf_listings` recreated) and set the five `CLOUDINARY_*` variables on the API host — epic 12

## Result

- API: `common/images` (config read at boot, signer, Cloudinary asset store, `ImageHost`, the only holder of the secret; dependency-cruiser rules `images-via-listings-only`, `images-no-domain`); `listings`: `POST /v1/seller/photo-uploads` (60 an hour per shop), `POST …/{id}/confirm`, `DELETE …/{id}`, `GET …/availability`; `photoUploadIds` on `POST /v1/seller/listings` (ready, the shop's, within 23 h, on no listing; `PHOTO_REQUIRED` for a used copy published without photo); daily `PhotoCleanup` (04:00); book page `listing.photos`.
- Migration `20261204100000_listing_photos` (`PhotoUpload`, `ListingPhoto`, CHECKs on ready report, 10 MB, positions 0–5, URL shape); rollback SQL tested on `binah_e0403` (down then deploy again, `migrate diff` empty).
- Web: section 03 (`listing-photos.tsx`, `lib/photo-upload.ts`: four guided places then up to six, dashed guide, progress, failure and « Réessayer », reorder, remove, client refusal of type and 10 MB, picker without `capture`), preview shows the main photo, unavailable state; book page stand with the photos (computer: row of thumbnails, « 1/3 »; phone: « L’exemplaire » drawer lists them).
- 04-02 tests adapted to the new rule: `seller-listings.e2e-spec.ts` attaches a ready upload where a used copy is published; `listing-form.test.tsx` lists section 03 and publishes a « Neuf » copy (a used one with photos is in `listing-photos.test.tsx`).
- Red → green (each behaviour broken, the guarding test failed, restored): signature check removed → `confirm refuses an unverified upload` 200≠400; size check removed → `oversize…` (the DB CHECK answered 500); `PHOTO_REQUIRED` removed → `used copy needs a photo` 201≠400; store filter removed from attach → `seven, foreign or pending` 201≠400; cleanup without the « not attached » filter → attached asset destroyed; photos reversed in the book service → `the copy’s photos in order`; production refusal removed → `images.config.spec` red; `noNetwork` removed → `images.module.spec` red; client 10 MB check removed and client `PHOTO_REQUIRED` check removed → `listing-photos.test.tsx` red.
- Cloudinary: three probe uploads (research) into `binah-shelf/listings`, all destroyed (`binah-shelf/listings/binah-shelf/listings/probe-0403-1796411021`, `binah-shelf/listings/probe-0403-1796411040`, `binah-shelf/listings/probe-0403-1796411361`); the folder holds 0 assets after.
- Not done: the `cdt` browser check (390/1440) and the Android emulator upload. Starting the dev servers inside `heavy` was refused by the permission guard; per the brief it was not retried another way. Criterion 5 stays `[~]` until that check runs.
- Remaining risks: the real direct upload from a browser (CORS of Cloudinary's upload endpoint, Android camera picker, throttled network) is untested in a browser; a preset recreated without « asset folder as public ID prefix » makes every confirm `UPLOAD_NOT_VERIFIED`.

### Rollback Notes

- Revert the merge; run `prisma/rollbacks/20261204100000_listing_photos.down.sql` (drops `ListingPhoto`, `PhotoUpload`, the enum; `Listing.photoUrl` keeps each copy's main photo).
- Assets stay at Cloudinary under `<CLOUDINARY_FOLDER>/listings`: list them with `cld admin resources type=upload prefix=binah-shelf/listings/` and delete those no `Listing.photoUrl` names.
- No feature flag: unsetting the five variables in development turns photos off (routes 503, form says unavailable); production refuses to start without them.
