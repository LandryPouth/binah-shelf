# Tasks — Story 11-02

## Status: done

## Pre-Implementation

- [x] Story 11-01 landed on `develop`; otherwise stop — not landed: branched from `story-11-01-ask-answer-notify` (PR #115) by the run's decision
- [x] Scout: `phone-verification/whatsapp-webhook/*`, its e2e, `whatsapp-event.ts`
- [x] Read this story's `spec.md` and `plan.md`

## Implementation

- [x] Move the webhook and its tests to `meta-webhook` with no behaviour change; suite green
- [x] Failing e2e: dispatch, forward statuses, STOP / START, codes unaffected, logs
- [x] Handlers registry; `notifications` status and opt-out handlers; migration and rollback file (`whatsapp:event inbound` dropped, see plan Decisions)
- [x] `/dev/whatsapp` and its dev route; dependency-cruiser rules

## Validation

- [x] Commands of `plan.md` green: `heavy ai-flow verify` 13/12 20:22 UTC on 54166ce6 (round 2 fixes included); earlier run 18:20 UTC (typecheck, test, lint, lint:deps ok; coverage level « evidence », no lcov report)
- [x] `cdt` on `/dev/whatsapp`

## Human to-do

- [ ] (before: deploy) Compte WhatsApp Business (Meta) : dans l'app Meta, abonner le webhook `/webhooks/whatsapp` aux champs `messages` (statuts **et** messages reçus), avec le même jeton de vérification qu'à l'epic 03. Les réponses « STOP » ne sont lues qu'avec ce compte ; d'ici là, tout passe par `/dev/whatsapp`.

## Result

- Branch from `story-11-01-ask-answer-notify` at `67e2521`. Commits: `5a5f4d0` move, `c9b3d42` statuses and opt-out, `a1a5d05` + `9b2f230` dev page, `5276960` reply language and traceable tests.
- `meta-webhook` (new, domain-free): controller, signature, limiter, schema, event rules, handler registry, generic service (statuses to the owner holding the id, inbound texts to every handler, `applyPending`), dev player; `meta-webhook/public` only for other modules (dependency-cruiser `meta-webhook-boundaries`, `meta-webhook-public-only`).
- `phone-verification` registers its codes as a status owner; `notifications` registers its outbox statuses and the STOP/START handler; the outbox skips an opted-out number (`SKIPPED · OPTED_OUT`).
- Migration `20261213190000_shared_meta_webhook` + `prisma/rollbacks/…down.sql`, both tested on a scratch database.
- Targeted runs on `binah12_test`: moved webhook e2e 14/14, `notifications-webhook` 9/9, `notifications` (11-01) green, migration tests 4/4, unit specs, web `dev-whatsapp` 5/5, `lint:deps` + its fixture tests 13/13.
- Browser check (13/12, `cdt`, agents' Chromium): `binah-heavy binah-serve` with the API on `binah12_browser`, a private copy of the dev DB migrated with this branch (dev DB not migrated). Existing admin account only, one dev code sent to a fake number (dev sender, no Meta). `/fr/dev/whatsapp` at 1440 px: the code listed masked with « FR » and « Envoyé »; « Marquer lu » → « Lu », the other buttons off; « Répondre » STOP → a French « Réponse texte » row. `/en/dev/whatsapp` at 390 px: English copy, the table scrolls sideways (status moved second afterwards). Tab closed, servers stopped. No screenshot committed.

### Rollback Notes
