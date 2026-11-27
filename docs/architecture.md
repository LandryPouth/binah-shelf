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

Outillage : les dernières versions stables de chaque outil, sans épingle (`pnpm up
--latest` pour renouveler). BeThl (`~/dev/saas/bethl`) sert de référence pour savoir
quoi installer (auth, throttling, OpenAPI, shadcn, i18n) ; les configurations sont
écrites pour ce projet avec les générateurs officiels, jamais copiées.

| Zone | Choix |
|---|---|
| API | NestJS 12 (ESM, Vitest), paquets officiels (`authentication`, `authorization`, `idempotency`, `webhooks`, `terminus`), Prisma 7 + `@prisma/adapter-pg`, Zod pour la validation partagée |
| Web | Next 16, React 19, Tailwind 4, next-intl, shadcn (style `new-york`) dans `packages/ui`, TanStack Query, react-hook-form + Zod |
| Qualité | TypeScript 7 (`tsc`), oxlint (type-aware), Vitest, dependency-cruiser |
| Écarts connus | le CLI Nest ne supporte pas encore TS 7 (build par `tsc`, dev par `node --watch`) ; Prisma 8 est en RC, on reste sur la 7 stable |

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
- Errors: one shape `{ error: { code, message, details?, requestId } }`. Raise
  `ApiError(status, 'STABLE_CODE', 'Message en français.')` for an expected failure;
  any other exception gets the French default of its status.
- Request DTOs: the global pipe rejects unknown fields (`whitelist` +
  `forbidNonWhitelisted`), but class-validator only sees fields that carry a
  decorator — a nested object or array must be declared with `@ValidateNested()` and
  `@Type(() => ChildDto)`, otherwise its contents pass unchecked.
- Logs: JSON through `AppLogger` (`new Logger(Context)` writes through it). Log
  personal data only under a key the redactor knows (`…Name`, `…Email`, `…Phone`,
  `…Address`, `adresse…`, `numero…`, secrets and codes); never log a raw exception
  message of a library.
- Money: integer XAF (`number` of francs), never floats; formatting `7 500 F` in
  `packages/shared`.
- Every write to stock or money is a transaction; idempotency keys on payment and
  webhook paths.
- Dev database: Postgres 16 in Docker on port **5433** (BeThl uses 5432).
