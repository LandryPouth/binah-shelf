# Tasks — Story 02-01

## Status: in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, the boards Connexion*, and Bethl's auth files named in `plan.md`

## Implementation

- [x] `User` and `Session` models, migration
- [x] `identity` module: register, login, me; password hashing; cookies; throttle
- [x] `identity/public` and the dependency-cruiser boundary rule
- [x] Same-origin rewrite; server API client forwards cookies; `getSessionUser()`
- [x] Sign-in modal from the boards (global overlay model, `/login` and `/signup` as redirects); safe `next`; account avatar initials
- [x] OpenAPI and client types regenerated

## Validation

- [x] Commands of `plan.md` green
- [x] Rendered at 390 px and 1440 px with `cdt`; sign-up and sign-in on the Android emulator with the virtual keyboard, then the emulator closed

## Result

### Rollback Notes
