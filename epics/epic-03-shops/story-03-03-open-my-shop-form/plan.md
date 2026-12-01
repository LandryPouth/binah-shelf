# Plan — Story 03-03

## Implementation Context

Likely files:
- `apps/api/src/shops/{shop-application.controller,shop-application.service,shop-application.dto}.ts` (draft, `PATCH`, `submit`, field rules), `packages/shared/src/shops.ts` (the specialities and activity types, the 120-character rule, shared by web and API);
- `apps/api/test/shops.e2e-spec.ts` (new cases);
- `apps/web/app/(onboarding)/sell/onboarding/page.tsx`, `apps/web/components/onboarding/{stepper,shop-step,preview,status-screen}.tsx`, `apps/web/lib/shops.ts`;
- `apps/web/components/account/*` or the account page (the « Ouvrir ma boutique » link only), `apps/web/components/auth/auth-form.tsx` (the « Ouvrir une boutique » link only);
- `apps/web/__tests__/onboarding.test.tsx`, `apps/web/messages/fr.json` (`onboarding`);
- regenerated OpenAPI files.

Search anchors: react-hook-form + Zod in `apps/web/components/auth/auth-form.tsx`; `Overlay` (drawer/dialog) in `packages/ui`; `PlaceholderPage` and the states of board Etats in `packages/ui/src/components/states.tsx`.

Execution mode: `STANDARD` (no migration: 03-01 landed the fields; ownership is the session's, as in 03-01). Scout pre-step: `no`.

Avoid: `apps/web/app/(reader)/stores/**` (story 03-05 runs beside this one); the admin pages (03-04).

Validation focus: server-side field rules (criterion 3); state machine `DRAFT → PENDING`, `CHANGES_REQUESTED → PENDING`, writes refused otherwise; both widths.

## Decisions

- **Field rules in `packages/shared`**, one source for the form and the API (Zod on the web, the DTO mirrors it; a test checks they agree).
- **Steps 3 and 4 shown « à venir »** rather than hidden: the board's « Étape N sur 5 » stays true and the seller learns what comes later.

## Test Plan

- e2e for criteria 3, 4, 5, 7; Web Vitest for 1, 2, 6 (preview, resume, statuses).
- Browser: `cdt` at 390 and 1440 px with an existing test reader, the full path to « en cours de vérification »; `cdt android` once for the keyboard over the form.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | live preview, boards | `apps/web/__tests__/onboarding.test.tsx::preview follows the fields`; `cdt` |
| 2 | draft resumed | `apps/web/__tests__/onboarding.test.tsx::resumes at the saved step` |
| 3 | server-side rules | `apps/api/test/shops.e2e-spec.ts::submit refuses missing fields and a long sentence` |
| 4 | send → pending, locked | `apps/api/test/shops.e2e-spec.ts::submit locks the application` |
| 5 | changes requested | `apps/api/test/shops.e2e-spec.ts::a change request reopens the draft` |
| 6 | status screens | `apps/web/__tests__/onboarding.test.tsx::status screens` |
| 7 | own application only | `apps/api/test/shops.e2e-spec.ts::another account cannot touch the draft` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no migration. Drafts written meanwhile stay as `DRAFT` rows, invisible to everyone but their owner.
