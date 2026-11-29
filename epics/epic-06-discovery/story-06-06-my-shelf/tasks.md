# Tasks — Story 06-06

## Status

planned

## Pre-Implementation

- [ ] Check 02-02 has landed on `develop`; otherwise stop
- [ ] Read `RULES.md`, this story's `spec.md` and `plan.md`, the epic's `## Boundaries` (approved), boards Favoris, Favoris-mobile, Livre-mobile
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing e2e for ownership, idempotency, 401, 404, 409
- [ ] Migration `ShelfItem`; module `shelf` with its dependency-cruiser rules
- [ ] `GET`, `PUT`, `DELETE /v1/shelf`; OpenAPI regenerated
- [ ] The heart on the book page (server state, optimistic, rollback toast, signed-out modal)
- [ ] `/shelf` from the boards, sold-out state, empty state, French copy

## Validation

- [ ] Commands of `plan.md` green
- [ ] `cdt` at 390 px and 1440 px with an existing test account

## Human to-do

## Result

### Rollback Notes
