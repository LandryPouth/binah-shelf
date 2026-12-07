# Epic 01 — Fondations

## Intent

- Problem: there is no code yet; every later epic needs a running monorepo, a real data path, and the mockup's tokens, logo, overlays and navigation, or each agent will invent its own. *(user-stated: "qu'aucun agent ne s'égare")*
- Actors: a developer agent running `/flow-run`; a reader opening a book page in a browser.
- Success signal: `pnpm dev` serves `/books/les-impatientes` with data read from Postgres through the API, styled only with Binah Shelf tokens, inside the mockup's navigation, at 390 px and 1440 px.
- Appetite: 5 stories; 01-06 added on 07/12/2026 for the owner's « shadcn partout » decision (06/12/2026), after the epic closed.
- No-gos: no auth, no seller tools, no search, no payment, no deployment (epic 12). Must not change: the business rules in `docs/product/business-rules.md`.
- Assumptions: (feasibility) BeThl's tooling copies over with renames only — tested by story 01-01; (usability) one Overlay component can serve both the mobile Drawer and the desktop Dialog of the mockup — tested by story 01-03; (feasibility) the token drift check can forbid raw colours in `apps/web` without blocking shadcn internals — tested by story 01-02.

## Backbone

Backbone: request a book page → API reads Postgres → page renders with tokens → inside the app shell with shared overlays

```text
s1
├── s2
│   ├── s3
│   └── s4
└── s5

s6
```

## Boundaries

- allowed: `apps/web` → `packages/ui`, `packages/shared`, `packages/openapi-client`
- allowed: `apps/api` → `packages/shared`
- forbidden: `packages/ui` → `apps/*`, `packages/openapi-client`
- forbidden: `apps/web` → Prisma or any database client
- forbidden: `apps/api` → `apps/web`, `packages/ui`

approved by: Landry Pouth

## Stories

1. [story-01-01-a-book-page-from-the-database](story-01-01-a-book-page-from-the-database/spec.md) — the monorepo runs and one book page reads real data through the API *(STANDARD)*
2. [story-01-02-tokens-and-logo](story-01-02-tokens-and-logo/spec.md) — Binah Shelf tokens, fonts, logo and favicon, with a check that forbids drifting from them *(STANDARD)*
3. [story-01-03-overlay-and-shared-components](story-01-03-overlay-and-shared-components/spec.md) — the Drawer/Dialog overlay and the shared rows, covers and tiles of the mockup *(STANDARD)*
4. [story-01-04-app-shell-and-states](story-01-04-app-shell-and-states/spec.md) — reader and seller navigation, footer, routes and empty/error/404 states *(STANDARD)*
5. [story-01-05-api-conventions](story-01-05-api-conventions/spec.md) — `/v1` errors, validation, OpenAPI drift check and structured logs *(STANDARD)*
6. [story-01-06-shadcn-everywhere](story-01-06-shadcn-everywhere/spec.md) — every control is a shadcn component, and a check refuses a native one *(STANDARD)*

## Context Strategy

- Default execution mode: `STANDARD`
- Scout pre-step: none (greenfield; BeThl is the reference, read file by file)
- Shared search anchors: `~/dev/saas/bethl` (copy source), `docs/design/maquette/binah.css`, `docs/design/tokens.md`, `docs/design/ui-rules.md`
- Areas to avoid: anything from BeThl's real-estate domain (property, visit, agent, geo, clips, chat)

## Readiness

ready — boundaries approved; commission (10 %) and auth (BeThl model) decided on 27/11/2026, neither touched by this epic.

## Exécution

Lancée le 27/11/2026 avec `/epic-run` (jusqu'à 4 agents), close le 28/11/2026. Chaque story : implémenteur,
relecteur adversarial neuf, correcteur, re-relecture, clôture, PR fusionnée sur `develop` après CI verte.

| Story | PR | Relecture | Fait marquant |
|---|---|---|---|
| 01-01 | #3 | 2 tours (tour 1 : 2 P1 turbo/dependency-cruiser) | squelette bout en bout : page livre servie par l'API |
| 01-02 | #4 | 1 tour, 8 P2 | tokens, polices, logo ; `check-tokens` |
| 01-05 | #5 | 3 tours (logs en liste blanche, différenciateur OpenAPI maison) | conventions `/v1`, `requestId`, logs sans données personnelles |
| 01-03 | #6 | 2 tours (confirmation mobile non testée, mouvement réduit) | un seul overlay : drawer en mobile, fenêtre sur PC |
| 01-04 | #7 | 1 tour, 10 P2 | coquilles, navigation « signet », recherche en îlots, états |

Décisions de l'humain pendant l'epic (27–28/11) : jamais de modale sur mobile (confirmations comprises),
navigation « signet » et recherche centrée sans bordure, « Panier » partout, « Mes livres » côté vendeur,
texte de la page d'erreur, recherche en direct (liste déroulante PC, drawer mobile) pour l'epic 06.

Contrôle sur émulateur Android (Pixel 8, Chrome) le 28/11 : accueil, page livre, espace vendeur, 404,
galerie `/design` (drawer, confirmation en drawer) — rendu et taps corrects, aucune barre de défilement
horizontale. En dev, l'émulateur exige `allowedDevOrigins: ["10.0.2.2"]` (ajouté), sinon la page ne
s'hydrate pas. Aucun champ de saisie n'existe encore en mobile : le test du clavier virtuel est reporté à
la première story qui en ajoute un (recherche, epic 06), avec la barre d'onglets masquée clavier levé.

Reste à faire par un humain : DSN Sentry avant tout déploiement (carte Trello « Vos actions »), valider le
rayon des boutons (16 px) et les couleurs des tuiles bento.
