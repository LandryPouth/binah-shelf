# Architecture

> Monolithe modulaire dans un monorepo pnpm/turbo, sur le modèle de BeThl

## Layout

```text
apps/web                 Next.js (App Router), shadcn/ui, Tailwind 4, next-intl (fr)
apps/api                 NestJS, Prisma, PostgreSQL, OpenAPI (/v1)
packages/ui              tokens + composants partagés (Overlay, TapRow, BookCover, Logo…)
packages/shared          types et règles pures partagés web/api (montants, statuts)
packages/openapi-client  types générés depuis apps/api/openapi.json
docs/design              maquette (cible visuelle), tokens, règles d'interface
docs/product             dossier technique, règles métier, étude initiale
```

Base de départ : la configuration de BeThl (`~/dev/saas/bethl`) — `turbo.json`,
`pnpm-workspace.yaml`, tsconfig, ESLint, `compose.yaml`, `scripts/db-guard.mjs`,
`packages/ui` (shadcn), `packages/openapi-client`, le module `auth` de l'API. On copie
puis on retire ce qui est propre à l'immobilier ; on ne garde aucun nom « bethl ».

## Boundaries

- allowed: `apps/web` → `packages/ui`, `packages/shared`, `packages/openapi-client`
- allowed: `apps/api` → `packages/shared`
- allowed: `packages/openapi-client` → nothing at runtime (generated types)
- forbidden: `packages/ui` → `apps/*`, `packages/openapi-client`
- forbidden: `apps/web` → Prisma or any database client (data only through the API)
- forbidden: `apps/api` → `apps/web`, `packages/ui`
- forbidden: inside `apps/api`, a module reading another module's Prisma models
  directly (go through its service)

approved by: Landry Pouth (27/11/2026)

Enforced by dependency-cruiser (`pnpm run lint:deps`), wired in story 01-01.

## Data and API conventions

- REST, versioned under `/v1`; OpenAPI written by the API, client types generated —
  a breaking diff fails `pnpm run api:check`.
- Money: integer XAF (`number` of francs), never floats; formatting `7 500 F` in
  `packages/shared`.
- Every write to stock or money is a transaction; idempotency keys on payment and
  webhook paths.
- Dev database: Postgres 16 in Docker on port **5433** (BeThl uses 5432).
