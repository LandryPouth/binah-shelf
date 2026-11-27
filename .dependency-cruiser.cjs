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
      to: { path: '(^|/)node_modules/(@prisma|prisma|pg)(/|$)|^(@prisma/[^/]+|prisma|pg)$|/generated/prisma' },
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
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    exclude: { path: '(^|/)(dist|\\.next|generated)/' },
  },
};
