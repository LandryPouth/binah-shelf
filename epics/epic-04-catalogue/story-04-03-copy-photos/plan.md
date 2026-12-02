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
| 5 | order on the book page | `apps/api/test/books.e2e-spec.ts::the copy's photos in order`; `cdt` |
| 6 | attach rules | `apps/api/test/listing-photos.e2e-spec.ts::seven, foreign or pending uploads are refused` |
| 7 | cleanup | `apps/api/src/listings/photo-cleanup.service.spec.ts::stale pending destroyed, attached kept, failure retried` |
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
