# Tasks — Story 04-08

## Status

planned

## Pre-Implementation

- [ ] Story 04-07 merged on `develop`, `develop` merged into the story branch; otherwise stop
- [ ] `pg_dump` of the worktree's dev database before migrating (kept outside the repo)
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing migration test (before-state: pending, refused with and without copy, ISBN free and taken)
- [ ] Migration and rollback script; schema; seed
- [ ] Remove the desk's book-sheet API, the statuses from the seam, seller search, listing status and DTOs; dependency-cruiser rule
- [ ] Remove the desk's « Fiches livres » UI and « Mes livres » pending and refused states; OpenAPI regenerated
- [ ] Docs: roadmap row 04, design README row 04, boards Admin-guichet* (repo and online canvas), epic 04 Boundaries

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] Rollback down then `prisma migrate deploy` on the test database
- [ ] `cdt` at 390 px and 1440 px: the desk as admin, « Mes livres » as seller

## Human to-do

## Result

### Rollback Notes
