# Binah Shelf

> Acquiers l'intelligence, un livre à la fois.

Marketplace de livres physiques, neufs et d'occasion, au Cameroun : les libraires
publient leurs propres exemplaires, les lecteurs commandent à une boutique, paient en
ligne et confirment la remise avec un code à 4 chiffres.

- Règles : [`RULES.md`](RULES.md) · métier : [`docs/product/business-rules.md`](docs/product/business-rules.md)
- Design : [`docs/design/README.md`](docs/design/README.md) — maquette : https://claude.ai/artifact/GTEcWHUVuHW7ctwii6dgDm
- Plan : [`docs/roadmap.md`](docs/roadmap.md), [`epics/`](epics/INDEX.md) (Coding Flow)

## Démarrer

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:up          # Postgres sur le port 5433
pnpm db:migrate
pnpm db:seed        # Les Impatientes chez Page 237
pnpm dev            # web :3000, api :8000
```

Puis <http://localhost:3000/books/les-impatientes>. Après un changement de route
de l'API : `pnpm generate:api` (régénère `apps/api/openapi.json` et le client typé).
`pnpm test` lance aussi les tests d'intégration de l'API sur des bases de test
créées à côté de la base de dev. Des groupes de fichiers tournent en même temps,
un fichier à la fois dans chaque groupe, chacun sur sa base : `binah_test`,
`binah_g2_test`, puis `binah_g3_test` (en général `<nom>_test` et `<nom>_g<n>_test`
pour la base donnée par `TEST_DATABASE_URL`). Leur nombre est `E2E_GROUPS`, de 1
à 4 : 2 par défaut, 3 en CI et pour `ai-flow verify`. Un seul fichier nommé
n'utilise que la première base. La
recherche (`search.e2e-spec.ts`, et son p95 mesuré en CI) passe ensuite, seule,
puis les temps d'écriture (`works-speed.e2e-spec.ts`), seuls aussi : à côté d'un
autre groupe, ils dépassent leurs budgets.

Contrôles : `pnpm typecheck`, `pnpm lint`, `pnpm lint:deps`, `pnpm test`, `pnpm build`.
