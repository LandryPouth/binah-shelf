# Tasks — Story 06-02

## Status

planned

## Pre-Implementation

- [ ] Read `RULES.md`, this story's `spec.md` and `plan.md`, boards Recherche, Recherche-mobile, Recherche-filtres-mobile
- [ ] Confirm the rayon list with the human (the spec's `Assumption (unconfirmed):` line) before writing the migration
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing e2e for filters, facets, validation, sort
- [ ] Migration: reference fields, `Store.city`, five conditions with the data step; tested on epic 01's data
- [ ] Filters, facets and sort in `GET /v1/search`; OpenAPI regenerated
- [ ] Seed: rayons, languages, details, five conditions, both cities
- [ ] `/search` chips, filters column, sort, mobile drawer, address mapping, French copy

## Validation

- [ ] Commands of `plan.md` green
- [ ] `cdt` at 390 px and 1440 px

## Human to-do

## Result

### Rollback Notes
