# Tasks — Story 03-01

## Status

planned

## Pre-Implementation

- [ ] Check epic 06 has landed on `develop` and the epic's `## Boundaries` are approved; otherwise stop
- [ ] Read `RULES.md`, this story's `spec.md` and `plan.md`, `apps/api/src/catalog/in-stock-copies.ts`, `apps/api/src/identity/public/index.ts`
- [ ] Set a worktree-own `TEST_DATABASE_URL` in `apps/api/.env`
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing e2e for criteria 1–6
- [ ] Migration: `Store` application fields and enums, `AuditEntry`; seed shops `APPROVED`
- [ ] Modules `shops` and `audit`, `RoleGrants` in `identity/public`, dependency-cruiser rules
- [ ] Application routes, admin queue and approve, `GET /v1/stores/{slug}`; OpenAPI regenerated
- [ ] Approved-shop filter in `in-stock-copies.ts`
- [ ] Web: `/sell/onboarding` (three states), `/admin` list, `/stores/[slug]`
- [ ] `docs/project-context.md`: shops and the seller role by approval

## Validation

- [ ] Commands of `plan.md` green
- [ ] `cdt` at 390 px and 1440 px with existing test accounts

## Human to-do

## Result

### Rollback Notes
