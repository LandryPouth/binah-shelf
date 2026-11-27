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
pnpm dev            # web :3000, api :8000
```

Contrôles : `pnpm typecheck`, `pnpm lint`, `pnpm lint:deps`, `pnpm test`, `pnpm build`.
