# Plan — Story 01-01

## Implementation Context

Likely files: root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.nvmrc`, `compose.yaml`, `scripts/db-guard.mjs`, `.dependency-cruiser.cjs`, `.github/workflows/ci.yml`; `apps/api/{src/main.ts,src/app.module.ts,src/prisma,src/catalog,prisma/schema.prisma,prisma/seed.ts,test/}`; `apps/web/{app/books/[slug]/page.tsx,lib/api.ts}`; `packages/shared/src/money.ts`; `packages/openapi-client/`.

Copy sources (read, copy, strip): `~/dev/saas/bethl/{package.json,pnpm-workspace.yaml,turbo.json,compose.yaml,scripts/db-guard.mjs,.github/workflows/ci.yml}`, `bethl/apps/api/{nest-cli.json,tsconfig*.json,eslint.config.mjs,src/main.ts,src/prisma,src/health}`, `bethl/apps/web/{next.config.mjs,tsconfig.json,eslint.config.mjs,vitest.config.ts}`, `bethl/packages/{openapi-client,shared}`.

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: BeThl modules property, visit, agent, geo, clips, chat, socket, cloudinary (later epic), Sentry (01-05 wires logs only).

## Technical Notes

- Keep BeThl's versions (Next 16, React 19.2, Nest 11, Prisma 6, Tailwind 4) to share fixes between the two repos.
- `catalog` module owns Book; Listing and Store live in it for now — splitting into `listings`/`stores` modules happens in epics 03–04 when they gain behaviour (record this in Decisions).
- Integration tests run on a real Postgres (`binah_test` database), never mocks for Prisma.

## Decisions

- Start from BeThl's tooling rather than `create-turbo`: same scripts, same CI, same agent habits.
- Port 5433 to run alongside BeThl's Postgres.

## Test Plan

- Unit: `packages/shared/src/money.test.ts` (formatting).
- Integration: `apps/api/test/books.e2e-spec.ts` (200 and 404 on the seeded DB).
- Web: `apps/web/__tests__/book-page.test.tsx` renders title, store, price from a mocked client response.
- Boundary: a fixture import checked by `lint:deps` (or a dependency-cruiser test config).

## Acceptance Traceability

| Criterion | Proof |
| --- | --- |
| install/migrate/seed | CI job log + `apps/api/test/books.e2e-spec.ts::seed exists` |
| GET 200 | `apps/api/test/books.e2e-spec.ts::returns the seeded book` |
| GET 404 | `apps/api/test/books.e2e-spec.ts::404 on unknown slug` |
| web page | `apps/web/__tests__/book-page.test.tsx::shows title store price` |
| boundary | `pnpm run lint:deps` on fixture |
| no "bethl" | `scripts/check-no-bethl.mjs` in `lint` |

## Commands

```bash
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Greenfield: revert the story branch.
