# Tasks — Story 04-07

## Status

planned

## Pre-Implementation

- [ ] Assumptions A1–A3 of `spec.md` confirmed by the owner; otherwise stop
- [ ] Story 04-06 on `develop` (it is, c6d74f8); `develop` merged into the story branch
- [ ] Scout: every reader of `rayon` and `language` (`plan.md`)
- [ ] Boards Vendeur-ajout and Vendeur-ajout-mobile rewritten (repo and online canvas), shown to the owner in Chrome
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Migration nullable `rayon` / `language` + rollback script; null-safe readers (facets, filters, book page tags, same-rayon rail)
- [ ] Failing tests: `book-resolution.spec.ts`, e2e criteria 2–11
- [ ] `catalog/book-resolution.ts` through `catalog/public`; `POST` and `PATCH /v1/seller/listings` with `book`; orphan cleanup; photo and description rules; price hint per work
- [ ] Remove the proposal flow (API routes, DTOs, web component, lib, `editionProposal` messages, their tests via `trash`)
- [ ] Web: `book-fields.tsx` with suggestions and the optional disclosure, in the form and the edit view; OpenAPI regenerated (`pnpm run generate:api`)

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] Migration up, rollback down, up again on the worktree's test database
- [ ] `cdt` at 390 px and 1440 px with a seller test account: suggestion path, new-book path, edit path

## Human to-do

## Result

### Rollback Notes
