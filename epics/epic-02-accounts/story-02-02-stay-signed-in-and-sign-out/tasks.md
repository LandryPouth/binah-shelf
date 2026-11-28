# Tasks — Story 02-02

## Status

planned

## Pre-Implementation

- [ ] Read `RULES.md`, this story's `spec.md` and `plan.md`, Bethl's refresh-token service and cron

## Implementation

- [ ] Refresh with rotation, grace window, reuse detection
- [ ] Logout, idempotent; cleanup job
- [ ] Web: refresh-once helper, private layouts redirect with a safe `next`
- [ ] Minimal sign-out button on the account placeholder

## Validation

- [ ] Commands of `plan.md` green
- [ ] `/cart` → `/login` → `/cart` round trip in `cdt`, at 390 px and 1440 px

## Result

### Rollback Notes
