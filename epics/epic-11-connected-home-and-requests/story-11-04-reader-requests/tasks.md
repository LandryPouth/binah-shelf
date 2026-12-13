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

- API: migration `20261213200000_reader_requests` (request details, `RequestSupport`, found facts, `hiddenAt`, CHECKs) and its rollback; `GET /v1/requests` (anonymous, tabs, keyset pages, « Trouvés » count), `POST /v1/requests` (full form, 10 open max, `bookSlug`), `POST|DELETE /v1/requests/{id}/support`, `GET /v1/requests/mine` + `supportedIds`; `RequestSweeps` (expiry daily, lock 8; found every 10 min, lock 9; `REQUEST_FOUND` to requester and supporters); `POST /v1/admin/requests/{id}/hide` journaled; `perUserSupport`; codes `OWN_REQUEST`, `TOO_MANY_OPEN_REQUESTS`; `catalog/public` `inStockOffersOf`, `bookIdOfSlug`; OpenAPI regenerated.
- Web: `/requests` per board Demande — sticky form panel (desktop) or drawer from « Demander un livre » (phone); suggestions « Il est déjà en vente : voir » / « Le demander quand même »; tabs with counts; rows with « moi aussi / vous aussi » and the found line; fr and en.
- Tests: `apps/api/test/reader-requests.e2e-spec.ts` (9), `apps/api/test/migrations/reader-requests.e2e-spec.ts` (2), `request-rules.spec.ts`, `request-cursor.spec.ts`, `apps/web/__tests__/requests-page.test.tsx` (5), 11-01's tests adapted (same assertions).

### Rollback Notes
