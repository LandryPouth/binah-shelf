/** Frontières approuvées (docs/architecture.md). Toute violation fait échouer `pnpm lint:deps`. */
// Database clients and SQL drivers: what apps/web and the shared packages never import.
const DRIVERS =
  '@prisma|@neondatabase|@supabase|@vercel/postgres|@libsql|prisma|pg|postgres|drizzle-orm|kysely|knex|typeorm|sequelize|mysql|mysql2|better-sqlite3|mongodb|mongoose';
const DATABASE_CLIENTS = [
  // the API's generated Prisma client, wherever it is reached from
  '(^|/)generated/prisma(/|$)',
  // resolved in node_modules…
  `(^|/)node_modules/(${DRIVERS})/`,
  '(^|/)node_modules/pg-[a-z-]+/',
  // …or unresolved (a bare name the importer does not depend on)
  `^(${DRIVERS})($|/)`,
  '^pg-[a-z-]+$',
];

module.exports = {
  forbidden: [
    {
      name: 'web-no-database',
      comment: 'apps/web lit les données uniquement via l\'API.',
      severity: 'error',
      from: { path: '^apps/web' },
      // Resolved (node_modules/…) or not (a bare package name when the app does not
      // depend on it): either way the import itself is the violation.
      to: { path: DATABASE_CLIENTS },
    },
    {
      name: 'packages-no-database',
      comment: 'Les packages partagés ne parlent jamais à une base : sinon apps/web y accéderait par eux.',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: DATABASE_CLIENTS },
    },
    {
      name: 'auth-library-in-identity-only',
      comment: 'Epic 02 : seuls les internes de identity parlent à @nestjs/authentication ; les autres modules passent par identity/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/(src|test)/identity/' },
      to: { path: ['(^|/)node_modules/@nestjs/authentication/', '^@nestjs/authentication($|/)'] },
    },
    {
      name: 'web-no-api',
      severity: 'error',
      from: { path: '^apps/web' },
      to: { path: '^apps/api' },
    },
    {
      name: 'api-no-web',
      severity: 'error',
      from: { path: '^apps/api' },
      to: { path: '^apps/web' },
    },
    {
      name: 'shared-and-client-are-leaves',
      comment: 'packages/shared et openapi-client ne dépendent ni d\'une app ni de packages/ui.',
      severity: 'error',
      from: { path: '^packages/(shared|openapi-client)' },
      to: { path: '^(apps|packages/ui)' },
    },
    {
      name: 'ui-isolated',
      comment: 'packages/ui ne dépend ni des apps ni du client API.',
      severity: 'error',
      from: { path: '^packages/ui' },
      to: { path: '^(apps|packages/openapi-client)' },
    },
    {
      name: 'api-no-ui',
      severity: 'error',
      from: { path: '^apps/api' },
      to: { path: '^packages/ui' },
    },
    {
      name: 'identity-public-only',
      comment: 'Les autres modules de l\'API n\'utilisent que identity/public (gardes, @CurrentUser, SessionUser) — epic 02.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/(src/identity/|src/app\\.module|test/identity/)' },
      to: { path: '^apps/api/src/identity/', pathNot: '^apps/api/src/identity/public/' },
    },
    {
      name: 'identity-no-domain',
      comment: 'identity ne dépend que de prisma, common et packages/shared — jamais du catalogue ni d\'un autre domaine.',
      severity: 'error',
      from: { path: '^apps/api/src/identity/' },
      to: { path: '^apps/api/src/', pathNot: '^apps/api/src/(identity|prisma|common|generated)/' },
    },
    {
      name: 'privileged-spaces-separate',
      comment: 'Story 02-03 : les espaces admin et vendeur ne dépendent pas l\'un de l\'autre ; ce qu\'ils partagent passe par identity/public ou common.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/(admin|seller)/' },
      to: { path: '^apps/api/src/(admin|seller)/', pathNot: '^apps/api/src/$2/' },
    },
    {
      name: 'shelf-boundaries',
      comment: 'Epic 06 : shelf n\'utilise que identity/public, le service exporté du catalogue (CatalogCopiesService, son DTO, et CatalogModule qui le fournit), prisma et common ; du client Prisma généré, seulement client et enums (jamais les modèles User ou Session).',
      severity: 'error',
      from: { path: '^apps/api/src/shelf/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(shelf/|identity/public/|catalog/(catalog-copies\\.(service|dto)|catalog\\.module)\\.ts$|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'catalog-no-shelf-no-identity',
      comment: 'Epic 06 : le catalogue ne dépend ni de shelf ni de identity.',
      severity: 'error',
      from: { path: '^apps/api/src/catalog/' },
      to: { path: '^apps/api/src/(shelf|identity)/' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    // Generated code stays in the graph (so rules see imports of it) but is not
    // walked: its internals are not ours to lint.
    doNotFollow: { path: '(^|/)(node_modules|generated)/' },
    tsPreCompilationDeps: true,
    exclude: { path: '^(apps|packages)/[^/]+/(dist|\\.next)/' },
  },
};
