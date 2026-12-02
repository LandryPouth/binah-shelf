# Tasks — Story 04-03

## Status

planned

## Pre-Implementation

- [ ] Stories 04-01 and 04-02 landed on the epic branch; otherwise stop
- [ ] The five Cloudinary variables in this worktree's `apps/api/.env` (the orchestrator sets them); never committed
- [ ] NEEDS RESEARCH items of `plan.md` answered with `ctx7`, recorded in Decisions
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Unit: signer and verifier vectors, delivery URL builder
- [ ] Failing e2e with the fake client: criteria 1–4, 6–9
- [ ] Migration (`PhotoUpload`, `ListingPhoto`), `common/images`, upload and confirm routes, attach on create, `PHOTO_REQUIRED`, cleanup cron
- [ ] Book page photos; web photo section (slots, reorder, client checks, camera); OpenAPI regenerated

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px; `cdt android` real upload on a throttled network, then emulator closed (`cdt android stop`, `cdt android kill-emulator`)
- [ ] `cld` shows the uploaded assets under `binah-shelf/listings`; test assets removed

## Human to-do

- [ ] (before: deploy) Move the app to its own Cloudinary account (keys, folder `binah-shelf/listings`, preset `binah_shelf_listings` recreated) and set the five `CLOUDINARY_*` variables on the API host — epic 12

## Result

### Rollback Notes
