# Story 04-03 — Les photos de mon exemplaire

## User Value

A reader buys a used copy on what they see: this copy, its cover, its defects (rule P4). The seller photographs the book on their phone and the pictures go straight to the image host, without passing through our API on a 3G link, and without anyone else being able to fill our storage.

**Must land first:** stories 04-01, 04-02.

## Requirements

- Photos per listing (*décidé par l'humain le 02/12*): 1 to 6, ordered, the first is the main one; **at least one (the cover) to publish a used copy** (any condition but `NEW`); optional for `NEW` (the generated cover is drawn); JPEG, PNG, WebP or HEIC, at most 10 MB each, stored at most 2000 px on the long side (the preset's incoming transformation).
- **Signed direct upload** (*décidé par l'humain le 02/12*):
  1. `POST /v1/seller/photo-uploads` (seller of an approved shop) → the API creates a pending upload row and answers the upload parameters it signed: cloud name, API key, timestamp, preset `CLOUDINARY_LISTING_PRESET`, a `public_id` it chose under `CLOUDINARY_FOLDER`, signature. The browser chooses nothing of these.
  2. The browser posts the file to Cloudinary's upload URL with them.
  3. `POST /v1/seller/photo-uploads/{id}/confirm` with Cloudinary's `version` and response `signature` → the API verifies the response signature with its secret, then reads the asset's authoritative `bytes`, `format`, `width`, `height` and folder from Cloudinary (server to server), refuses and destroys anything over 10 MB, of another format or outside the folder, and marks it ready.
  4. Creating or editing a listing (04-02's routes) takes the ordered list of the seller's ready uploads; `ListingPhoto` rows are written in the same transaction, and `Listing.photoUrl` is the main photo's delivery URL (so epic 06 readers stay unchanged).
- Delivery URLs are built by the API only, of the shape the CHECK `Listing_photoUrl_allowed` and `allowedPhotoUrl()` accept, with **free** transformations only: automatic improvement, automatic quality and format, cropping (*décidé par l'humain le 02/12*: no background removal, no « fond harmonisé »).
- Removing a photo or a listing's photos destroys the asset on Cloudinary (after the transaction; a failure is retried by the cleanup).
- **Daily cleanup** (*décidé par l'humain le 02/12*): pending uploads older than 24 h and ready uploads never attached after 24 h are destroyed on Cloudinary, then their rows removed; idempotent, a Cloudinary failure leaves the row for the next run.
- Configuration: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_LISTING_PRESET`, `CLOUDINARY_FOLDER` (`apps/api/.env.example` documents them). Without them, the photo routes answer 503 `IMAGES_NOT_CONFIGURED` and the form says photos are unavailable; production refuses to start without them; a partial configuration is refused everywhere. **No dev transport** (*décidé par l'humain le 02/12*). The secret never leaves the API and is never logged.
- Photos are not pre-moderated (*décidé par l'humain le 02/12*).
- Web: section « 03 Photos de l'exemplaire » of boards Vendeur-ajout and Vendeur-ajout-mobile: four guided slots (Couverture, Dos, Défaut, + Tranche) then free slots up to 6, dashed framing guide, reorder, remove, progress and failure per photo, the client refusing a file over 10 MB or of another type before sending (the server still decides). Copy corrected: the board's « Peu importe le fond : Binah Shelf l'harmonise » and « on l'a éclaircie automatiquement » are not shown. On a phone, the file input offers the camera.
- The reader preview and the book page show the main photo; the book page's « L'exemplaire » shows the listing's photos in order.

## Acceptance Criteria

- [x] Given a seller of an approved shop, when they ask for an upload, then the answer carries a signature for a `public_id` under `CLOUDINARY_FOLDER` and the preset, and never the API secret.
- [x] Given a confirm call whose response signature does not match the API's computation, when sent, then 400 `UPLOAD_NOT_VERIFIED` and nothing is marked ready.
- [x] Given a verified upload whose asset Cloudinary reports at 10.5 MB, as a GIF, or outside the folder, when confirmed, then it is refused, the asset is destroyed and the row is not ready.
- [x] Given a used copy with no ready photo, when the seller publishes it, then 400 `PHOTO_REQUIRED`; given a `NEW` copy with none, then it publishes and readers see the generated cover.
- [x] Given three ready photos attached in the order cover, back, defect, when a reader opens the copy's book page at 390 px and 1440 px, then the main image is the cover and « L'exemplaire » shows the three in that order. *(API order proven by `listing-photos.e2e-spec.ts::the copy’s photos in order`, rendering by `book-page.test.tsx`; real browser 05/12 (`cdt`, real Cloudinary uploads): at 1440 the main image is the cover with « 1/3 » and three thumbnails in order, at 390 the cover with « 1/3 » and the « L'exemplaire » drawer lists the three in order — see tasks.md Result.)*
- [x] Given seven photos, another seller's upload id, or an upload not ready, when attached to a listing, then 400 and nothing is written.
- [x] Given a pending upload 25 hours old and an attached photo, when the daily cleanup runs, then the first is destroyed and removed and the second is untouched; given Cloudinary failing, then the row stays for the next run.
- [x] Given the API without Cloudinary variables in development, when the seller opens the form, then the photo section says photos are unavailable, a `NEW` copy can still be published, and the photo routes answer 503; given production without them, then the API refuses to start.
- [x] Given the whole test suite, when it runs, then no request leaves for Cloudinary (the client is replaced in tests; signing and verification are unit-tested with fixed vectors).

## Edge Cases

- The seller leaves mid-upload: the pending row is cleaned the next day.
- HEIC from an iPhone: stored as uploaded, delivered in an automatic format the browser shows.
- A photo's delivery URL longer than 512 characters: impossible by construction (fixed transformation, short ids); asserted by a unit test.
- Two tabs reorder at once: the last write wins on the listing, in one transaction.

## UX

Boards Vendeur-ajout, Vendeur-ajout-mobile (section 03); emulator check of the camera picker and upload on a throttled network.

## Out of Scope

Background removal, any paid transformation, photo moderation or removal by an admin (epic 10), editing photos of an existing listing (04-06 reuses these routes).
