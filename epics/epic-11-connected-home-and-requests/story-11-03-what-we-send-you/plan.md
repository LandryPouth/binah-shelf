# Plan — Story 11-03

## Implementation Context

Likely files:
- a migration (`NotificationPreference`, `NotificationConsent`) and its rollback file;
- `apps/api/src/notifications/{preferences.controller,preferences.service,notifications.service}.ts`;
- `apps/api/test/notification-preferences.e2e-spec.ts`;
- `apps/web/components/account/my-account/*` (the « notifications » section leaves `SOON_SECTIONS`), `apps/web/components/account/notifications/*`, the epic 03 code step component reused (`apps/web/components/onboarding/*`; find its name);
- `apps/web/components/requests/*` (the WhatsApp line);
- `apps/web/messages/fr.json` (`notifications`, `account.soon.notifications` removed);
- regenerated OpenAPI files.

Search anchors: `SOON_SECTIONS`, `soon.notifications`, `PhoneVerifications`, `MyPhoneDto`, the code step's `Code-whatsapp` component.

Execution mode: `STANDARD` (consent and personal data, on 11-01's module, no new boundary). Scout pre-step: `no`.

Avoid: `apps/api/src/requests/*` (11-04, 11-05 in parallel), except reading consent through `notifications/public`.

Validation focus: nothing is sent without consent for the current number; per-user writes.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decision 2: a verified number and consent per kind. The code step is epic 03's, on WhatsApp (simulated until the Meta account exists); no SMS channel is added. SMS alongside WhatsApp comes after the proof of concept.
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **Consent is per number**, not per account: the person who says yes is the holder of that number at that time.
- **The four kinds default to on at consent**, as on board Compte. Before consent, nothing is sent at all.
- **Opt-out by « STOP » wins over the switches.** Only the reader, from their phone, can undo it (Meta's opt-out rules).
- `REQUEST_FOUND` (story 11-04) has no preference of its own: it obeys `REQUEST_ANSWERED`'s « Réponses à mes demandes ». Key the preference check on `PREFERENCE_KIND_OF[kind]` (`notifications/public`), never on the kind (11-04 review round 2).

## Test Plan

- TDD: e2e for consent, kind off, no consent, number change, ownership.
- Web Vitest: the section, the switches, the disabled Phase 2 rows, the request form line.
- Browser: `cdt` at 390 and 1440 px with an existing test account and the dev code.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | consent after code | `apps/api/test/notification-preferences.e2e-spec.ts::consent turns the four kinds on` |
| 2 | kind off | `apps/api/test/notification-preferences.e2e-spec.ts::kind off skips` |
| 3 | no consent | `apps/api/test/notification-preferences.e2e-spec.ts::verified for a shop is not consent` |
| 4 | new number | `apps/api/test/notification-preferences.e2e-spec.ts::new number needs new consent` |
| 5 | ownership | `apps/api/test/notification-preferences.e2e-spec.ts::own preferences only` |
| 6 | boards | `apps/web/__tests__/account-notifications.test.tsx::section and switches`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction. It drops both tables and deletes the migration's `_prisma_migrations` row. Without consent rows, nothing is sent (safe direction).
