# Plan — Story 04-03

## Implementation Context

Likely files:
- new `apps/api/src/common/images/{images.module,cloudinary-signer,cloudinary-client,images.config}.ts` (sign upload params, verify response signature, read an asset, destroy; config check at boot like `common/phone-messages`);
- `apps/api/src/listings/{photo-uploads.controller,photo-uploads.service,listing-photos,photo-cleanup.service}.ts`; `seller-listings.service.ts` (attach ordered photos, `PHOTO_REQUIRED`);
- migration `<ts>_listing_photos`: `PhotoUpload` (id, storeId, publicId unique, status, bytes, format, width, height, version, createdAt, readyAt) and `ListingPhoto` (listingId, uploadId, position, unique per listing and position, ≤ 6 by CHECK or service under a lock), cascade on listing delete;
- `apps/api/src/catalog/{books.service,book-page.dto}.ts` (« L'exemplaire » photos, read through the seam);
- `apps/api/.env.example` (five variables, comments in French as today);
- tests: `apps/api/src/common/images/*.spec.ts` (fixed signature vectors), `apps/api/test/listing-photos.e2e-spec.ts` (fake client), `apps/web/__tests__/listing-photos.test.tsx`;
- web: `apps/web/components/seller/listing-photos*.tsx`, `apps/web/lib/photo-upload.ts`, `fr.json` (`listingPhotos`).

Search anchors: `allowedPhotoUrl`, `Listing_photoUrl_allowed`, `PhoneCodeSender` (config refusal pattern), `session-cleanup.service.ts` (cron), `signDirectUpload` of the reference project named in `docs/architecture.md`.

Execution mode: `STRICT` (new external trust boundary, hostile uploads, a secret). Scout pre-step: `no`.

NEEDS RESEARCH (with `ctx7`, recorded with URL, quote and date in Decisions before coding):
- the exact parameters Cloudinary signs on an upload with a signed preset, and the response-signature formula (`public_id` and `version`);
- the Admin API call that returns an asset's `bytes`, `format`, `width`, `height`, `asset_folder`;
- that automatic improvement, `q_auto`, `f_auto` and the crop used are not add-ons on the Free plan.

Avoid: identity, shops internals; 04-04's edition picker files.

Validation focus: the secret never in a response or a log; verification before any trust; size and format from Cloudinary, never from the client; cleanup idempotence; no network call to Cloudinary in tests.

## Security Questions (for the STRICT review)

- Who may act: SELLER with an approved shop; an upload belongs to the caller's shop, checked on confirm and attach.
- Hostile input: the client's file (type, size, content) is only trusted after Cloudinary's own report; the client's `version`/`signature` only through verification; `public_id` never from the client.
- Secret: `CLOUDINARY_API_SECRET` only in `common/images`; `SAFE_KEYS` unchanged unless a key is proven non-personal and non-secret.
- Abuse: uploads per shop limited (e.g. 60 an hour, recorded) so one seller cannot fill the account.

## Decisions

- Décidé par l'humain le 02/12: 1–6 photos, first main; cover required for used, optional for NEW; JPEG/PNG/WebP/HEIC ≤ 10 MB, stored ≤ 2000 px; signed direct upload verified by the API; daily orphan cleanup; no dev transport, tests never call Cloudinary; no « fond harmonisé », free improvement and cropping only; no pre-moderation.
- Environment (set up by the orchestrator on 02/12 in the human's account, cloud `dhgmmipec`, Free plan): folder `binah-shelf/listings`; signed preset `binah_shelf_listings` (unsigned false, asset folder `binah-shelf/listings` as public_id prefix, allowed formats jpg/jpeg/png/webp/heic, incoming transformation crop limit 2000×2000, tags `binah-shelf,listing`, overwrite false, unique filename true).
- The 10 MB limit is not a preset setting: enforced by reading the asset's `bytes` from Cloudinary on confirm (the response signature covers only `public_id` and `version`, so a client-sent `bytes` is not trusted).
- Uploads are attached by id at listing create/edit, not keyed on a listing: the seller adds photos before the listing exists, without a draft first.
- 04-02's e2e « a published copy is found by readers » used a used copy without photo: it is updated to attach one (the rule is new here, not a weakened expectation).
- Research (04/12/2026, `ctx7` /websites/cloudinary, then checked on the account with two probe uploads into `binah-shelf/listings`, destroyed at once):
  - Upload signature — https://cloudinary.com/documentation/signatures: « From your POST body, take every parameter except `file`, `cloud_name`, `resource_type`, and `api_key`, and include `timestamp` … sort alphabetically by parameter name, and join the pairs with `&`. Append your API secret … then hash. » The doc vector (`bfd09f95…`) is the unit test's.
  - Response signature — https://cloudinary.com/documentation/response_signatures: « A string with the `public_id` and `version` parameters … `public_id=sample&version=1315060510abcd` ». The page prints `b4ad47fb…` as its SHA-1, which it is not (`912d90b6…`); the formula itself matched a real upload's `signature`. SHA-256 (64 hex) accepted too.
  - Admin API `GET /v1_1/<cloud>/resources/image/upload/<public_id>` (basic auth) returns `bytes`, `format`, `width`, `height`, `asset_folder`, `version` (https://cloudinary.com/documentation/ts_how_can_i_get_the_size_or_dimensions_of_an_image_by_its_public_id; checked live). Upload API `POST /image/destroy` (signed) answers `ok`, then `not found` (both count as gone).
  - `e_improve` is a standard effect (https://cloudinary.com/documentation/ts_why_is_my_image_blurry), `f_auto`, `q_auto`, `c_limit` standard transformations; background removal is the add-on and is not used. Delivery: `c_limit,h_1600,w_1600/e_improve/f_auto,q_auto`.
- The preset has `use_asset_folder_as_public_id_prefix`: a signed `public_id` is prefixed by the asset folder (a probe with `binah-shelf/listings/x` became `binah-shelf/listings/binah-shelf/listings/x`). So the API signs `asset_folder=<CLOUDINARY_FOLDER>/listings` and a bare `public_id=<uuid>`; the stored id is `<CLOUDINARY_FOLDER>/listings/<uuid>`, which `confirm` verifies. A recreated preset (epic 12) must keep that option (`.env.example` says so).
- `PhotoUpload.version` is `BIGINT` (Cloudinary's version is Unix seconds: an `INTEGER` overflows in 2038).
- A ready upload is attachable within 23 h; the cleanup takes unattached uploads after 24 h: the hour between keeps a listing from taking an asset the cleanup is destroying.
- Superseded by review round 1 (04/12): refused uploads and « Retirer » never delete the row. They mark it `DISCARDED` (with `discardedAt`, CHECK `PhotoUpload_discarded_dated`), then destroy the asset (best effort). A signed ticket stays usable about an hour at Cloudinary, so the row stays until the daily cleanup (24 h after creation, far beyond the ticket), keeps counting in every limit, cannot be confirmed (404) nor attached (`attachablePhotos` takes `READY` only), and the cleanup destroys its asset again: a late upload with the old ticket is caught.
- Review round 1, limits per shop, all counting every row (removed and refused included): 60 an hour, 150 a day, 30 on no listing (pending, ready or removed, until the cleanup; five listings' worth); all `429 TOO_MANY_UPLOADS` with their own message, counted under the per-shop advisory lock. Why: Cloudinary's Admin API allows 500 calls an hour for the whole account (read on 04/12 from the `x-featureratelimit-limit: 500` response header of one read-only Admin call, Free plan) and every confirm is one Admin read. One shop alone stays at 60 an hour; several shops together can still reach 500 (Remaining Risks).
- Review round 1, races: « Retirer » runs in one transaction that locks the upload (`FOR UPDATE`, as `attachablePhotos` does), refuses `PHOTO_ATTACHED` if a listing took it, marks it `DISCARDED`, commits, then destroys; a listing created at the same moment either takes it first (the removal answers 409) or finds it `DISCARDED` (`PHOTO_NOT_AVAILABLE`). Two confirms of one upload: the loser of the `PENDING → READY` update reads the row again and answers it when it is `READY` with the same version (404 if it was removed meanwhile).
- Review round 1, cleanup: a failed destroy dates the row (`cleanupFailedAt`); each run takes never-failed rows first (`cleanupFailedAt` nulls first, then oldest), so failing rows never block the others; the log says how many due rows failed at least once and are still there.
- Review round 1, the preset limits each side to 2000 px (`c_limit` incoming transformation): a confirmed asset over 2000 px a side was not sent through it, so it is refused `UPLOAD_NOT_VERIFIED` and destroyed. HEIF: the preset accepts `jpg, jpeg, png, webp, heic` (read with `cld admin upload_preset binah_shelf_listings`, unchanged), so the client no longer offers `image/heif` nor `.heif`; a HEIC with no MIME type passes on its `.heic` name.
- Open question for the browser check (the coordinator tests it on the emulator): the picker's `accept` is `image/jpeg,image/png,image/webp,image/heic,.heic`. Whether an Android camera or gallery still offers its photos with this list, and whether a phone labels a HEIC photo `image/heif` (then refused by the client as « Format refusé »), is untested.
- Review round 1, configuration: `CLOUDINARY_CLOUD_NAME` alone (what the readers' photo allow-list reads) is « unavailable » outside production, like no variable at all; production still refuses to start without all five; any other partial set is refused everywhere (`.env.example` says so).
- Review round 1, the migration `20261204100000_listing_photos` was edited in place (`DISCARDED`, `discardedAt`, `cleanupFailedAt`, the new CHECK) rather than adding one: it exists only on this unmerged branch; both local databases were rolled back with its down SQL and deployed again (`migrate diff` empty).
- Review round 1, web: the preview's main photo is the first ready one; a failed photo blocks « Publier » and « Garder en brouillon » (`photosFailed`: never saved without a photo the seller thinks is there), as one on its way does; screen readers hear the progress at 0, 50 and 100 % only (the visible percent is `aria-hidden`); after a move the focus stays on the moved photo (its other arrow once the pressed one is disabled); the book page thumbnails are plain buttons with `aria-pressed` in a labelled group (no tablist). Unused keys `book.copyPhotos.tag` and `listingPhotos.title` removed.
- Tests: the unit suite blanks the five variables; the e2e suite sets test-only values (never `.env`'s), and under `NODE_ENV=test` the real asset store's transport refuses every request; the photo e2e replaces `AssetStore` with an in-memory Cloudinary. `listings/public` exports `PhotoCleanup` for its e2e, as `identity/public` exports the session cleanup.
- `GET /v1/seller/photo-uploads/availability` tells the form whether photos can be sent (read server-side by `/seller/books/new`). The page's photos: `BookPageDto.listing.photos` (the copy's `ListingPhoto` URLs in order, read through the seam `copyPhotos`); a copy with only `photoUrl` (the seed) shows that one.

## Test Plan

- TDD unit: signing and response verification against fixed vectors; delivery URL builder against the CHECK regex and `allowedPhotoUrl`.
- e2e with a fake `CloudinaryClient` (criteria 1–4, 6–9); Vitest for the photo section (client-side refusal, order, slots).
- Browser: `cdt` desktop, then `cdt android` with a real upload to the dev environment on a throttled network (riskiest assumption); close the emulator after.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | signed params, no secret | `apps/api/test/listing-photos.e2e-spec.ts::upload parameters are signed and carry no secret` |
| 2 | bad response signature | `apps/api/src/common/images/cloudinary-signer.spec.ts::rejects a forged response`; e2e `confirm refuses an unverified upload` |
| 3 | size, format, folder | `apps/api/test/listing-photos.e2e-spec.ts::oversize, wrong format or folder is destroyed` |
| 4 | cover required for used | `apps/api/test/listing-photos.e2e-spec.ts::used copy needs a photo, new does not` |
| 5 | order on the book page | `apps/api/test/listing-photos.e2e-spec.ts::the copy’s photos in order`; `apps/web/__tests__/book-page.test.tsx::the copy's photos in order…`; `cdt` (not run) |
| 6 | attach rules | `apps/api/test/listing-photos.e2e-spec.ts::seven, foreign or pending uploads are refused` |
| 7 | cleanup | `apps/api/test/listing-photos.e2e-spec.ts::stale pending destroyed, attached kept, failure retried` (real database) |
| 8 | not configured | `apps/api/test/listing-photos.e2e-spec.ts::503 without configuration`; `apps/api/src/common/images/images.config.spec.ts::production refuses to start` |
| 9 | no network in tests | `apps/api/src/common/images/images.module.spec.ts::tests use the fake client` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; assets already uploaded stay in `binah-shelf/listings` and can be removed with `cld` by folder. `Listing.photoUrl` values remain valid URLs.
