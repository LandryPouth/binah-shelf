# Tasks — Story 06-01

## Status

planned

## Pre-Implementation

- [ ] Read `RULES.md`, this story's `spec.md` and `plan.md`, the epic `index.md`, boards Recherche, Recherche-resultats-mobile, Etats
- [ ] `rg` BeThl's search approach; record what is reused
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing e2e for accents, typo, ISBN, sold out, two shops, invalid query
- [ ] Migration: extensions, normalised search text, trigram index
- [ ] `GET /v1/search` (DTO, service, controller), OpenAPI regenerated
- [ ] Seed with the boards' catalogue (idempotent)
- [ ] `/search?q=` page, listing card, empty and error states, French copy

## Validation

- [ ] Commands of `plan.md` green
- [ ] `cdt` at 390 px and 1440 px

## Human to-do

## Result

### Rollback Notes
