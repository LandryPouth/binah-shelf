# Tasks — Story 02-05

## Status

planned

## Pre-Implementation

- [ ] Read `RULES.md`, this story's `spec.md` and `plan.md`, Bethl's social auth service, controller and link spec; check the current Graph API version

## Implementation

- [ ] `SocialAccount`; Google and Facebook providers; `state` + PKCE
- [ ] Find, link or create, in that order; missing-email path through the 02-04 confirmation
- [ ] `GET /v1/auth/providers`; buttons only when configured; French error messages

## Validation

- [ ] Commands of `plan.md` green
- [ ] `/login` with fake keys in `cdt` at 390 px and 1440 px

## Human to-do

- [ ] (before: later) Create the Google OAuth client and the Meta app, set their callback URLs to `…/api/v1/auth/social/{google,facebook}/callback`, and put their keys in the API's `.env`

## Result

### Rollback Notes
