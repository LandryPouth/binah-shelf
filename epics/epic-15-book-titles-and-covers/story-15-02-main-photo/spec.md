# Story 15-02 — La photo principale, choisie par le vendeur

## User Value

A seller chooses which photo of their copy readers see first. It might be the whole book on a table rather than a close-up of a worn corner. That photo loads first everywhere: the offer's gallery, the cards, the search results, and the image shared on WhatsApp or found on Google. Without a choice, the first photo is used, as today.

## Requirements

### Today *(repo-observed)*

- A copy's photos are `ListingPhoto` rows with a `position`, unique per copy (`@@unique([listingId, position])`).
- « The first is the main one » (story 04-03): `Listing.photoUrl` is the first photo's URL, written on create (`apps/api/src/listings/seller-listings.service.ts:133`) and on each replace (`my-listings.service.ts:169`, `replacePhotos` at `:327-339`, `mainUrl = uploadIds[0]`).
- The seller changes the main photo only by moving a photo first with the arrows of `apps/web/components/seller/listing-photos.tsx:48` (« reorder (the first is the main one) »).
- Readers get the photos in `position` order (`apps/api/src/catalog/in-stock-copies.ts:297-302`, `offerPhotos`). Cards read `Listing.photoUrl` through `copyDetails`.

### The choice

- `ListingPhoto.isMain`, a boolean, false by default.
  - A partial unique index `(listingId) WHERE isMain` guarantees **at most one main photo per copy**, in the database.
- Which photo is the copy's main photo:
  - the one with `isMain`;
  - else its first by `position` (the fallback).
- `Listing.photoUrl` always holds that photo's URL. It is written by `listings` only, in the same transaction as any change of photos or of the choice, so the summaries, `copyDetails`, the cards and the Open Graph image keep reading one column.
- **Seller API:**
  - the create body (`seller-listings.dto.ts`) and the edit body (`photoUploadIds`) gain an optional `mainUploadId`;
  - it must be one of the body's photos, else 400 `MAIN_PHOTO_NOT_IN_PHOTOS`, a new code in the shared list and the `errors` catalogue fr/en;
  - left out on create: none chosen (the first is used);
  - left out on edit: the current choice is kept if that photo stays, and cleared if it is removed;
  - `MyListingPhotoDto` gains `isMain`.
- **A main photo removed:**
  - the choice is cleared, and the copy falls back to its first remaining photo;
  - `Listing.photoUrl` follows in the same transaction;
  - no photo left: the existing publish rule applies (`PHOTO_REQUIRED`, or story 15-01's kept cover).
- **Reader order:** `offerPhotos` answers the main photo first, then the others by `position`. The book page offer's gallery therefore opens on it. `SearchItemDto.photoUrl` / `BookCardDto.photoUrl` are unchanged in name; their description says « the copy's main photo ».
- **Seller form** (`listing-photos.tsx`, create and edit):
  - each photo has « Photo principale » (a radio-like toggle from `packages/ui`, one at a time), and the main one carries a « Principale » badge;
  - the arrows still order the others;
  - with no choice, the first shows the badge « Principale » in a muted style, to say it is the fallback;
  - the preview (`listing-preview.tsx`) and the « Mes livres » row (`book-row.tsx`) show the main photo.

### How many photos *(owner, 13/12)*

- `PHOTOS_MAX = 6` (`apps/api/src/listings/listing-rules.ts:52`) stays: « 6 photos ça va, la couverture prise en ligne comprise ».
- The single rule, owned by 15-01: a published copy has **between 1 and 6 pictures in all**, a kept edition cover (story 15-01) counting as one. The main photo is chosen among the seller's photos; with no photo and a kept cover, the cover is the copy's picture.
- Whichever story lands second carries the shared check (15-01 owns the cover count; this story keeps the limit as it is).

### The book page with 1 or many photos *(owner, 13/12)*

- The offer's gallery looks good with **one** photo as with six:
  - 1 picture: shown large, no thumbnail strip, no empty slots, no arrows;
  - 2 to 6 pictures: the gallery opens on the main photo, the others follow as thumbnails that scroll (`ScrollArea`, bar at the edge), swipe on a phone;
  - the layout never reserves room for photos that do not exist.

## Acceptance Criteria

- [x] Given a copy with photos A, B, C and `mainUploadId` B, when it is created, then B has `isMain`, `Listing.photoUrl` is B's URL, the book page offer lists B, A, C, and the search card of that book (when this copy is the cheapest and its edition has no cover) shows B.
- [x] Given two rows of one copy set `isMain` directly in the database, then the second write fails on the unique index (at most one main photo per copy).
- [x] Given `mainUploadId` that is not among the body's photos, then 400 `MAIN_PHOTO_NOT_IN_PHOTOS` with the sentence in the seller's language, and nothing changes.
- [x] Given main photo B is removed on edit (photos A, C sent), then no photo has `isMain`, `Listing.photoUrl` is A's URL, and the card shows A; given every photo removed on a published copy, then `PHOTO_REQUIRED` as today.
- [x] Given an edit that only reorders A and C with B kept as main, then B stays main.
- [x] Given a copy created before this story (no `isMain`), then nothing changes: its first photo is its main photo, and `photoUrl` is unchanged.
- [x] Given offers with 1, 2 and 6 pictures, when the book page renders, then with 1 there is no thumbnail strip and no arrow, with 2 and 6 the gallery opens on the main photo and lists the others as thumbnails (web test on the gallery component).
- [x] Browser check at 390 px and 1440 px: the book page with 1, 2 and 6 pictures; choose a main photo in « Vendre » and in « Mes livres », see the badge, remove it and see the fallback badge on the first, and check the book page gallery and the search card.

## Edge Cases

- Two tabs choosing different main photos: the last save wins, and the unique index forbids two at once.
- A photo moved first while another is main: the main stays main (order and choice are independent).
- A draft: the same rules, nothing public.

## UX

- Board `Vendeur-ajout*` (photos step) and `Mes livres` edit.
- Copy fr/en via messages:
  - « Photo principale » / « Main photo »;
  - « Principale » / « Main »;
  - « Choisissez la photo que les lecteurs verront en premier. » / « Choose the photo readers see first. ».

## Out of Scope

- Cropping.
- Auto-choosing a photo by quality.
- A main photo for a shop's storefront.
