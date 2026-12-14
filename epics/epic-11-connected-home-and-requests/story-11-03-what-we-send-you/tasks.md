# Tasks — Story 11-03

## Status: in-progress

## Pre-Implementation

- [x] Stories 11-01 and 11-02 landed on `develop`; otherwise stop. Not landed yet: the coordinator stacked this branch on `story-11-02-shared-meta-webhook` (bf665e7a), so 11-03 merges after 11-02 (decision in `plan.md`)
- [x] Read this story's `spec.md` and `plan.md`, boards Compte, Compte-notifs-mobile, Code-whatsapp*

## Implementation

- [x] Failing e2e: consent, kind off, no consent, new number, ownership
- [x] Migration and rollback file; preference routes; `notify()` checks; OpenAPI regenerated
- [x] « Ce qu'on vous envoie » section and drawer; request form WhatsApp line; French copy

## Validation

- [x] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy`
- [x] `cdt` at 390 px and 1440 px with an existing test account

## Human to-do

- [ ] (before: deploy) Compte WhatsApp Business (Meta) : la confirmation du numéro du lecteur utilise le modèle de code de l'epic 03 ; rien de plus à créer, mais sans compte la confirmation n'arrive qu'en simulé (terminal de l'API).

## Result

- Commits: ba1f7f99 (API: consent per number, one switch per kind, migration + rollback, OpenAPI), 7494ecfc (web: section, drawer, /requests line, fr/en copy), 327db787 (decisions), afb32fb5 (dependency-cruiser exemption for the preferences e2e).
- Tests: `apps/api/test/notification-preferences.e2e-spec.ts`, `apps/api/test/migrations/notification-preferences.e2e-spec.ts`, `apps/web/__tests__/account-notifications.test.tsx` (10); 11-01/11-02 notification e2e now give consent through `consentedNumber` (the no-number case expects `NO_CONSENT`).
- Verify: `heavy ai-flow verify` green (typecheck, test, lint, lint:deps), evidence `.coding-flow/runs/2026-12-13T21-26-49-436Z-verify.json`; no coverage figure printed.
- Browser (copy `binah17_browser`, existing reader, agents' Chromium): 1440 px `/fr/account` with no number shows « Confirmer mon numéro » and every switch disabled; code step with the dev code, consent prompt, « Oui, sur WhatsApp » turns the four kinds on; one switch off survives a reload; Phase 2 rows disabled; 390 px TapRow « 3 alertes actives sur 4 » opens the drawer; `/en/account` in English; `/fr/requests` checkbox « Me prévenir sur WhatsApp au +237 6•• •• •• 12 » toggles « Réponses à mes demandes » both ways; no console error.
- Browser, review round 1 fixes (copy `binah17_browser`, same reader, 390 px): drawer « Ne plus rien recevoir » 24 px below the last switch, in danger red, reachable above the drawer's safe-area padding; number row reads « Changer le numéro WhatsApp »; the tab bar never covers a row once scrolled; no console error.
- Risks: none left on the purge (the hook plus the `lockNumberFacts` serialisation, review round 2, see `plan.md`); `PREFERENCE_KIND_OF` shape must merge with 11-04; no confirmation on « Ne plus rien recevoir ».

### Rollback Notes

See `plan.md` § Rollback: revert, then run `apps/api/prisma/rollbacks/20261213210000_notification_preferences.down.sql` in one transaction.

## Acceptance Traceability

- apps/api/test/notification-preferences.e2e-spec.ts::consent turns the four kinds on
- apps/api/test/notification-preferences.e2e-spec.ts::kind off skips
- apps/api/test/notification-preferences.e2e-spec.ts::verified for a shop is not consent
- apps/api/test/notification-preferences.e2e-spec.ts::new number needs new consent (+ `…::new number needs new consent, after the purge too`, `…::a number another account verified never goes back to the old reader, after the purge too` — review round 1)
- apps/api/test/notification-preferences.e2e-spec.ts::own preferences only
- apps/web/__tests__/account-notifications.test.tsx::section and switches
