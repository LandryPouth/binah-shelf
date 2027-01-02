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
- forbidden: `apps/api/src/admin` ↔ `apps/api/src/seller` (story 02-03: what they share goes through `identity/public` or `common`)
- allowed: `apps/api/src/shelf` (story 06-06) → `identity/public`, the catalog's `CatalogCopiesService` and its DTO (`catalog-copies.{service,dto}.ts`, provided by `CatalogModule`), of the generated Prisma client only `client` and `enums`, `prisma`, `common`; forbidden: `apps/api/src/catalog` → `shelf`, `identity` (epic 06's `## Boundaries`, rules `shelf-boundaries` and `catalog-no-shelf-no-identity`)
- allowed: `apps/api/src/listings` (epic 04, story 04-02: the only writer of `Listing`, except its stock columns from epic 05) → `identity/public`, `shops/public` (`ownApprovedShop`), `catalog/public` (the sellers' edition search, an edition's work), `audit/public`, `prisma`, `common`, the generated client; forbidden: `catalog` → `listings`; any module → `listings` internals (only `listings/public`); `listings` → `catalog` internals (only `catalog/public`); `admin` → `catalog`, `listings` (story 04-08: no review of book sheets). Rules `listings-boundaries`, `listings-public-only`, `catalog-public-only`, `admin-no-catalog-listings` (epic 04's `## Boundaries`, approved 02/12/2026)
- allowed: the API module `inventory` (epic 05, planned: stock, movements, holds, thresholds) → `identity/public`, `shops/public` (`ownApprovedShop`), `prisma`, `common`, of the generated Prisma client only `client` and `enums`, `packages/shared`; allowed: `listings` → `inventory/public` (the opening balance), later `checkout` / `orders` → `inventory/public` only. Writes: `Listing.quantity`, `Listing.reservedQuantity` and `Listing.lowStockThreshold` only from `inventory` (amends epic 04's « only writer of `Listing` » for these three columns), `StockMovement` and `StockReservation` only from `inventory`; the catalog seam only reads `Listing` columns. Forbidden: `inventory` → the internals of `catalog`, `listings`, `shops`, `identity`; `catalog` → `inventory`; any module → `inventory` internals. Rules `inventory-boundaries`, `inventory-public-only` (epic 05's `## Boundaries`, approved by Landry Pouth on 05/12/2026)
- allowed: the API module `ledger` (story 08-04, the double-entry record of money, rule A5) → `prisma`, of the generated Prisma client only `client` and `enums`; only `payments` and `admin` use it, through `ledger/public` (`Ledger.post`, `balanceOf`, `totals`). Writes: `LedgerTransaction` and `LedgerEntry` from `ledger` only, never updated nor deleted (database triggers, which also refuse at commit an entry that does not balance; `ledger-writes.spec.ts`). Rules `ledger-boundaries`, `ledger-only-from-payments`, `ledger-public-only`
- allowed: the API module `reputation` (epic 18: reliability facts, story 18-01, and blind ratings, story 18-04) → the `public/` of `orders`, `disputes`, `moderation`, `listings`, `shops`, `identity`, `audit` and `phone-verification`, `prisma`, `common`, of the generated Prisma client only `client` and `enums`, `packages/shared`; forbidden: `reputation` → `payments` (story 18-07 will make `payments` read it); any module and the tests → `reputation` internals (only `reputation/public`). Writes: `ReliabilityFact` and `ReliabilityFault` from `reputation/reliability` only (`reliability-writes.spec.ts`), `Rating` from `reputation/ratings` only (`rating-writes.spec.ts`). Rules `reputation-boundaries`, `reputation-public-only`
- account deletion (02-06 anonymises the user, so no cascade fires): a module that keeps rows per reader registers what it removes in `identity/public`'s `AccountDeletionHooks` (`register((tx, userId) => …)`, module `AccountDeletionHooksModule`); identity runs every hook inside its deletion transaction and never imports the module (story 06-06: `shelf`)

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
- Logs: JSON through `AppLogger` (`new Logger(Context)` writes through it).
  Structured fields are an **allowlist**: only the keys of `SAFE_KEYS`
  (`apps/api/src/common/logging/redact.ts`) are written, as primitives; any other key
  is `[redacted]`. To log a new field, add its key there, only if its value can never be
  personal data or a secret, and say why in the story. Never interpolate user data into
  a message (free text is scrubbed of emails, phones and credentials, not of names).
  Pass an `Error` itself (`logger.error(err)`): the logger keeps its type, code and
  frames, never a library's message.
- Routes outside `/v1`: none; a root route (Swagger UI, payment callback) is added to
  `ROOT_ROUTES` in `apps/api/src/app.setup.ts`, otherwise it answers 404.
- Money: integer XAF (`number` of francs), never floats; formatting `7 500 F` in
  `packages/shared`.
- Every write to stock or money is a transaction; idempotency keys on payment and
  webhook paths.
- Dev database: Postgres 16 in Docker on port **5433** (BeThl uses 5432).
