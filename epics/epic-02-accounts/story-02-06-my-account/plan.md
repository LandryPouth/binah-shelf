# Plan — Story 02-06

## Implementation Context

Likely files:
- `apps/api/src/identity/{me.controller,account.service}.ts`;
- `apps/api/test/account.e2e-spec.ts`;
- `apps/web/app/(reader)/account/{page,sections/*}.tsx`;
- `packages/ui` (the overlays and states are reused, nothing new expected);
- `apps/web/messages/fr.json`;
- a user-agent parser: a small existing dependency, chosen and recorded.

Sources: `~/dev/saas/bethl/apps/api/src/users/` (profile update), `bethl/apps/web/app/[locale]/settings/` (security section).

Execution mode: `STANDARD`. The risky parts (sessions, deletion) reuse what 02-02 proved. Scout pre-step: `no`.

Avoid: the stats sentence with fake numbers; any address or payment field.

Validation focus:
- ownership of `/v1/me*` (no id from the request);
- deletion anonymises and revokes;
- mobile drawer vs desktop dialog;
- no fake figures.

## Decisions

- **Delete = anonymise + `deletedAt`, not a hard delete.** Later epics' orders reference the user, and money rows must keep their history (business rules on the ledger). The email is freed for a new sign-up.
- **The figures sentence is hidden until it has real data.** No zeros, no placeholder figures.

## Test Plan

- API: Supertest e2e for criteria 1–6.
- Web: Vitest for the sections and the deletion confirmation.
- Browser: `cdt` at 390 and 1440 px for criteria 7–8, then the Android emulator for the drawers and the keyboard, closed afterwards.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | rename | `apps/api/test/account.e2e-spec.ts::rename and 81 chars refused`; `cdt` |
| 2 | password change keeps this session | `apps/api/test/account.e2e-spec.ts::change password revokes the others` |
| 3 | wrong current password | `apps/api/test/account.e2e-spec.ts::wrong current password` |
| 4 | devices | `apps/api/test/account.e2e-spec.ts::list, revoke one, revoke others` |
| 5 | not another user's session | `apps/api/test/account.e2e-spec.ts::foreign session 404` |
| 6 | delete | `apps/api/test/account.e2e-spec.ts::delete anonymises, frees the email, revokes` |
| 7 | drawer vs dialog | `apps/web/__tests__/account.test.tsx`; `cdt` + emulator |
| 8 | boards, « à venir », no fake figures | `apps/web/__tests__/account.test.tsx::no figures without orders`; `cdt` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no schema change.
