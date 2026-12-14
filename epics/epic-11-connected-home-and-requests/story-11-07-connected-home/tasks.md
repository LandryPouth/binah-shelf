# Tasks — Story 11-07

## Status: in-progress

## Pre-Implementation

- [x] Stories 11-04 and 11-06 and the whole of epic 07 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Accueil-connecte, Accueil-connecte-mobile, Accueil-connecte-gouts-mobile

## Implementation

- [x] Failing rules spec and e2e
- [x] Migration and rollback file; `home` module, routes and rules; public exports needed from `orders`, `shops`, `requests`; dependency-cruiser
- [x] Signed-in `/` with tiles, picks, similar, tastes dialog, shops; `ProductView`, `POST /v1/me/views` from the book page, daily purge; French and English copy; bento layout (no seed change: the seed has no users)

## Validation

- [x] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy`
- [x] `cdt` at 390 px and 1440 px with existing test accounts

## Human to-do

- [ ] (before: deploy) Apply migrations `20261214230000_connected_home` then `20261214230100_reader_week_picks` with the release (rollback files next to them, to run in the reverse order); nothing else to do by hand.

## Result

- API: `GET /v1/me/home` (private, `no-store`), `PUT /v1/me/tastes`, `POST /v1/me/views` (one view per book per day, purged at 90 days, erased with the account), in `home/` behind `home/public` and three dependency-cruiser rules. Each block reads in its own transaction with a statement timeout and is left out when it fails.
- Web: the connected home on `/` for a signed-in reader (the public home moved unchanged to `components/home/public-home.tsx`), the « Vos goûts » dialog, the view beacon on the book page.
- Tests: `apps/api/test/connected-home.e2e-spec.ts` (11 after review round 3, on a private test database), `apps/web/__tests__/connected-home.test.tsx` (17), `home.test.tsx`, `scripts/lint-deps.test.mjs` (4 new cases).
- Browser check (cdt, one tab, `binah-heavy binah-serve` against `binah40_browser`, a `pg_dump` of `binah` with this migration; account `test.reader`, existing): 1440 and 390 px in fr, 390 px in en. Hello, picks, « En route » (`/orders/BNH-1212-0006`), « Demande exaucée », city tile, action tile, similar rail, « Ce qu'on retient », « Vos libraires ». Tastes saved (PUT 200): the sentence and the picks changed at once. Book page: `POST /v1/me/views` 204, one row. No horizontal overflow at 390, no console error. Data edited in the copy only: test.reader's password, one order set ACCEPTED, one FOUND request.
- Fixed from the browser: bento rows grow with their content (the picks' price line was cut at 1440); the taste chip class moved out of the `"use client"` module (a server component got a client reference, so the chips lost their style); the order tile wraps on a phone; no-break spaces before `? : !` in the `connectedHome` messages.
- No seed change (the seed has no users).
- Review round 4 (PASS, P3 only), fixed: no picks nor similar books when the reader's own copies could not be read (e2e, 12 cases now); the shelf's reads take the home's bounded transaction; views capped at 300 an account a day; develop merged, migrations renamed `20261214230000_connected_home` and `20261214230100_reader_week_picks` (sorted after develop's), rollback then redeploy checked on a private test database.

### Rollback Notes

See `plan.md` → Rollback: revert the merge, then the two rollback files in reverse order (`20261214230100_reader_week_picks.down.sql`, then `20261214230000_connected_home.down.sql`).
