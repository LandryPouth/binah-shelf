/** Frontières approuvées (docs/architecture.md). Toute violation fait échouer `pnpm lint:deps`. */
module.exports = {
  forbidden: [
    {
      name: 'web-no-database',
      comment: 'apps/web lit les données uniquement via l\'API.',
      severity: 'error',
      from: { path: '^apps/web' },
      // Resolved (node_modules/…) or not (a bare package name when the app does not
      // depend on it): either way the import itself is the violation.
      to: {
        path: [
          // the API's generated Prisma client, wherever it is reached from
          '(^|/)generated/prisma(/|$)',
          // database clients and SQL drivers, resolved in node_modules…
          '(^|/)node_modules/(@prisma|@neondatabase|prisma|pg|postgres|drizzle-orm|kysely|mysql|mysql2|better-sqlite3)/',
          '(^|/)node_modules/pg-[a-z-]+/',
          // …or unresolved (a bare name the app does not depend on)
          '^(@prisma|@neondatabase)/',
          '^(prisma|pg|postgres|drizzle-orm|kysely|mysql|mysql2|better-sqlite3)($|/)',
          '^pg-[a-z-]+$',
        ],
      },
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
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    // Generated code stays in the graph (so rules see imports of it) but is not
    // walked: its internals are not ours to lint.
    doNotFollow: { path: '(^|/)(node_modules|generated)/' },
    tsPreCompilationDeps: true,
    exclude: { path: '(^|/)(dist|\\.next)/' },
  },
};
