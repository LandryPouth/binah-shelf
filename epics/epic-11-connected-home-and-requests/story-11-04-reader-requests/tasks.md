# Tasks — Story 11-04

## Status: in-progress

## Pre-Implementation

- [x] Story 11-01 landed on `develop`; otherwise stop (branched from `story-11-01-ask-answer-notify`, PR #115, at 67e2521)
- [x] Read this story's `spec.md` and `plan.md`, boards Demande, Demande-mobile

## Implementation

- [x] Failing e2e: anonymity, limit, supports, found, expiry, hide
- [x] Migration and rollback file; reader routes; sweeps; admin hide; OpenAPI regenerated
- [x] `/requests` full page and mobile drawer; French and English copy; seed: none (no account to own a request, see plan Decisions)

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy`
- [ ] `cdt` at 390 px and 1440 px with existing test accounts

## Human to-do

- [ ] (later) Drop the private databases of this run once the story is merged: `binah13_test`, `binah13_shadow`, `binah13_browser` (local Postgres :5433).
- [ ] (later) The request cover photo (« Une photo de la couverture ? ») is deferred to its own story (epic 11 `## Follow-ups`).
- [ ] (before: deploy) Compte WhatsApp Business (Meta) : faire approuver le modèle `request_found` (« Votre livre « {title} » est en vente chez {shop} : {price} »), puis renseigner `WHATSAPP_TEMPLATE_REQUEST_FOUND` sur Render.

## Result

- Browser check (13/12, `binah-serve` on the private copy `binah13_browser`, existing reader account, sample requests added on the copy only): `/fr/requests` and `/en/requests` at 1440 and 390 px — form panel, tabs with counts, rows, « moi aussi » → « vous aussi » (42) kept after reload and undone, « Trouvés » line « 2 boutiques · dès 3 000 F » with « Voir l'offre », own request « votre demande » without button, mobile drawer with « Il est déjà en vente : voir » / « Le demander quand même »; no console error. Fixed on the way: `shell.close` and `book.conditions` sent to the client, drawer padding, English quotes in `en.json`.
- API: migration `20261213200000_reader_requests` (request details, `RequestSupport`, found facts, `hiddenAt`, CHECKs) and its rollback; `GET /v1/requests` (anonymous, tabs, keyset pages, « Trouvés » count), `POST /v1/requests` (full form, 10 open max, `bookSlug`), `POST|DELETE /v1/requests/{id}/support`, `GET /v1/requests/mine` + `supportedIds`; `RequestSweeps` (expiry daily, lock 8; found every 10 min, lock 9; `REQUEST_FOUND` to requester and supporters); `POST /v1/admin/requests/{id}/hide` journaled; `perUserSupport`; codes `OWN_REQUEST`, `TOO_MANY_OPEN_REQUESTS`; `catalog/public` `inStockOffersOf`, `bookIdOfSlug`; OpenAPI regenerated.
- Web: `/requests` per board Demande — sticky form panel (desktop) or drawer from « Demander un livre » (phone); suggestions « Il est déjà en vente : voir » / « Le demander quand même »; tabs with counts; rows with « moi aussi / vous aussi » and the found line; fr and en.
- Tests: `apps/api/test/reader-requests.e2e-spec.ts` (9), `apps/api/test/migrations/reader-requests.e2e-spec.ts` (2), `request-rules.spec.ts`, `request-cursor.spec.ts`, `apps/web/__tests__/requests-page.test.tsx` (5), 11-01's tests adapted (same assertions).

### Rollback Notes
