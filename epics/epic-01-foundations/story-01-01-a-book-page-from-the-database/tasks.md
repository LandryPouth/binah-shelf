# Tasks — Story 01-01

## Status

planned

## Pre-Implementation

- [ ] Read `RULES.md`, `docs/architecture.md`, this story's `spec.md` and `plan.md`
- [ ] Read BeThl's root `package.json`, `turbo.json`, `compose.yaml`, `ci.yml`

## Implementation

- [ ] Root tooling copied and renamed (`@binah/*`, port 5433, no "bethl")
- [ ] `apps/api`: Nest bootstrap, Prisma module, schema + migration, seed, `GET /v1/books/:slug`, OpenAPI export
- [ ] `packages/openapi-client` generated; `packages/shared` money formatting
- [ ] `apps/web`: `/books/[slug]` server page through the typed client
- [ ] dependency-cruiser config from the epic Boundaries; `lint:deps` script
- [ ] `ci.yml` with Postgres service
- [ ] `.coding-flow/config.json` validation commands confirmed against the real scripts

## Validation

- [ ] Commands of `plan.md` green

## Result

### Rollback Notes
