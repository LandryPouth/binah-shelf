# Tasks — Story 10-07

## Status: planned

## Pre-Implementation

- [ ] Branch from `develop`
- [ ] Read `spec.md`, `plan.md`, `identity/public/roles.ts`, `access-token.provider.ts`, `login-failures.ts`, `scripts/grant-role.ts`, `role-section.tsx`

## Implementation

- [ ] Migration `admin_second_factor` with rollback
- [ ] TOTP, cipher, recovery codes (red unit tests first)
- [ ] `RolesGuard`: 404 for non-admins on admin-only routes, 403 `SECOND_FACTOR_REQUIRED` (red e2e first, coverage of every admin route)
- [ ] `/v1/me/second-factor*` routes, limit, journal codes (red e2e first)
- [ ] Reset script and its spec
- [ ] Web: 404 gate, code screen, setup with QR code and recovery codes, messages fr/en
- [ ] `docs/product/business-rules.md`, `.env.example` (`SECOND_FACTOR_KEY`)

## Validation

- [ ] Commands of `plan.md` green, through `heavy ai-flow verify --story`

## Acceptance Traceability

1. 
2. 
3. 
4. 
5. 
6. 
7. 
8. 
9. 
10. 
11. Browser check (cdt), recorded in `## Result`.
