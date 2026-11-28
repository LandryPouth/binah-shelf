# Tasks — Story 02-01

## Status

planned

## Pre-Implementation

- [ ] Read `RULES.md`, this story's `spec.md` and `plan.md`, the boards Connexion*, and Bethl's auth files named in `plan.md`

## Implementation

- [ ] `User` and `Session` models, migration
- [ ] `identity` module: register, login, me; password hashing; cookies; throttle
- [ ] `identity/public` and the dependency-cruiser boundary rule
- [ ] Same-origin rewrite; server API client forwards cookies; `getSessionUser()`
- [ ] `/login` and `/signup` from the boards; safe `next`; account avatar initial
- [ ] OpenAPI and client types regenerated

## Validation

- [ ] Commands of `plan.md` green
- [ ] Rendered at 390 px and 1440 px with `cdt`; sign-up and sign-in on the Android emulator with the virtual keyboard, then the emulator closed

## Result

### Rollback Notes
