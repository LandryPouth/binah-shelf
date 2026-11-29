# Epic 06 — Découverte

## Intent

- Problem: a visitor can open one book page by its address, but cannot find a book: the home, `/search` and `/shelf` are « à venir » placeholders, and the book page shows one listing without rule P5. *(repo-observed: `apps/web/app/(reader)/{page,search/page,shelf/page}.tsx`, `apps/api/src/catalog/books.service.ts`)*
- Actors:
  - a visitor, signed out, on a phone on 3G or on a computer;
  - a signed-in reader who keeps copies aside (story 06);
  - the API's catalog module, which answers what is in stock and where.
- Success signal: on `/`, a visitor types « oyono » in the search, sees live results under the field, opens « Voir les N résultats », filters by condition and price, opens one shop's copy and sees only that shop (P5). Signed in, they keep it on `/shelf`. At 390 px and 1440 px, with the mockup's boards.
- Appetite: 6 stories.
- No-gos:
  - no cart, no « Ajouter au panier » that works (epic 07); no delivery modes or fees on the book page (epic 07);
  - no price or stock alerts, no book requests (epic 11);
  - no « pour vous » match or recommendations (epic 11); no « Suivre » a bookshop, no Phase 2 (business rules, Hors MVP);
  - no seller tools, no photos upload (epics 03–04): copies without photos show the generated cover;
  - no identity change: epic 02 runs at the same time.
- Must not change: the epic 01 shell, navigation and API conventions; the `/books/[slug]` address already in use.
- Assumptions:
  - (feasibility) Postgres `unaccent` + `pg_trgm` answer a title, author or ISBN search accent- and case-free under 100 ms on the pilot catalogue (a few thousand copies), without a search engine. Tested by story 06-01.
  - (usability) live results in a drawer above the keyboard work on Android Chrome with the tab bar hidden while typing. Tested by story 06-05, on the emulator.
  - (value) a card that names one shop's copy, never « N boutiques · dès X F », is enough to choose without a comparator (rule P5). Tested by stories 06-01 and 06-03.

## Backbone

Backbone: arrive on the home → search → narrow the results → open one shop's copy → keep it on the shelf

```text
s1
├── s2
│   └── s3
│       └── s6
└── s4
    └── s5
```

- Story 01 is the walking skeleton: `/search?q=` reads in-stock copies from Postgres through the API and links each one to its book page.
- Two chains run in parallel after s1. Chain A (s2 → s3 → s6) owns the catalogue schema, the search filters, the book page and the shelf. Chain B (s4 → s5) owns the home and the live search in the bars. They share the listing card of s1, `apps/web/messages/fr.json`, and `apps/web/app/(reader)/search/page.tsx`: s2 adds the filters to its results branch, s5 its idle branch (no `q`) in a separate `idle.tsx`. The second of the two to land merges `develop` first.
- s5 comes after s4 because the live search also opens under the home's hero field, which s4 builds.
- **s6 needs epic 02's story 02-02 (sessions, sign-out, private-page redirects) landed on `develop` before it starts.** It reads the signed-in user only through `apps/api/src/identity/public`.

## Boundaries

- allowed: `apps/api/src/catalog` → `apps/api/src/prisma`, `apps/api/src/common`, `packages/shared`
- allowed: `apps/api/src/shelf` (new, story 06) → `apps/api/src/identity/public` (guard, `@CurrentUser`, `SessionUser`), the exported service of `apps/api/src/catalog`, `apps/api/src/prisma`, `apps/api/src/common`
- forbidden: `apps/api/src/shelf` → `identity` internals (services, token code, `User` / `Session` Prisma models)
- forbidden: `apps/api/src/catalog` → `shelf`, `identity`
- forbidden: `apps/web` storing a token or reading the session other than through `lib/session.ts`

approved by:

## Stories

1. [story-06-01-search-a-book](story-06-01-search-a-book/spec.md) — `/search?q=` finds in-stock copies by title, author or ISBN, accent- and case-free; one card = one shop's copy *(STRICT)*
2. [story-06-02-filter-and-sort-results](story-06-02-filter-and-sort-results/spec.md) — rayons, condition, price, language, city and shop filters with counts, sort, mobile filter drawer; the book reference gains the fields the boards show *(STRICT)*
3. [story-06-03-one-shops-copy](story-06-03-one-shops-copy/spec.md) — the book page shows only the copy's shop; last copy and sold-out cases of rule P5; « L'exemplaire » and « La boutique » drawers *(STANDARD)*
4. [story-06-04-public-home](story-06-04-public-home/spec.md) — the home of the boards Main and Accueil-mobile, from real copies and shops, with honest fallbacks *(STANDARD)*
5. [story-06-05-live-search](story-06-05-live-search/spec.md) — results while typing: a dropdown under the field on a computer, a drawer above the keyboard on a phone *(STANDARD)*
6. [story-06-06-my-shelf](story-06-06-my-shelf/spec.md) — a signed-in reader keeps a copy aside with the heart and finds it on `/shelf` *(STRICT)*

## Context Strategy

- Default execution mode: `STANDARD`. Stories 01 and 02 are `STRICT` (migrations), story 06 is `STRICT` (a new signed-in endpoint over user-owned rows, and a migration).
- Scout pre-step: none. The patterns are already in the repo:
  - `apps/api/src/catalog/*` and `apps/api/test/books.e2e-spec.ts` (endpoint, DTO, e2e on the real test database);
  - `apps/web/lib/books.ts`, `apps/web/app/(reader)/books/[slug]/page.tsx`, `apps/web/__tests__/book-page.test.tsx`;
  - `packages/ui/src/components/{top-nav,tab-bar,book-cover,rail,tap-row,overlay,states,glass-bar}.tsx`, `packages/ui/src/hooks/use-hero-search.ts`.
- Reference for search: BeThl's search (`~/dev/saas/bethl`): `rg -n "unaccent|pg_trgm|similarity" ~/dev/saas/bethl/apps/api` first. Reuse its approach if it has one (vault rule *eng-shared-modules-first*), never a home-made `includes()`.
- Boards (`docs/design/maquette/`): Main, Accueil-mobile, Recherche, Recherche-mobile, Recherche-resultats-mobile, Recherche-filtres-mobile, Recherche-live, Recherche-live-mobile, Livre, Livre-mobile, Livre-exemplaire-mobile, Favoris, Favoris-mobile, Etats, Etats-mobile. The online artifact is the rendered reference.
- Mockup data (Aïcha, Page 237, the Oyono titles, the prices) becomes the development seed, never content written in a component.
- Areas to avoid while epic 02 runs:
  - `apps/api/src/identity/**`, `apps/web/app/login`, `apps/web/app/signup`, `apps/web/app/(reader)/account/**`, `apps/web/lib/{session,auth-client,auth-redirect,safe-next}.ts`;
  - the account and sign-in parts of `apps/web/components/shell/reader-navigation.tsx`: s5 adds only the live search there, and rebases on `develop` before it starts.
- Shared test database: both epics' e2e suites default to the same `binah_test` database, and one suite's clean-up breaks the other's users mid-run (seen on 29/11 while planning: `auth.e2e-spec.ts` failed only while 02-02's suite ran). Run this epic's suites against their own database through `TEST_DATABASE_URL` (a name ending in `_test`, e.g. `binah_e06_test` on the dev Postgres, port 5433), set in the worktree's ignored `apps/api/.env`; `apps/api/test/global-setup.ts` creates, migrates and seeds it on the first run.
- Shared generated files: `apps/api/openapi.json` and `packages/openapi-client/src/schema.ts` change in both epics. On a merge conflict, never hand-merge them: take either side, then `pnpm run generate:api`. Prisma migrations of the two epics touch different tables; a migration folder is never edited after it has landed.

## Human prerequisites

None: no external service. Copy and product decisions are listed under Readiness.

## Readiness

not ready — blocking items:

1. `## Boundaries`: the new `shelf` module (story 06) needs the human's approval (`approved by:` is empty).
2. Story 06-02: `Assumption (unconfirmed):` the list of rayons.
3. Story 06-03: `Assumption (unconfirmed):` what the purchase bar shows before the cart exists (epic 07).
4. Story 06-03: `Assumption (unconfirmed):` « Me prévenir s'il revient » and « Demander ce livre » before epic 11.
5. Story 06-04: `Assumption (unconfirmed):` the commission figure of the seller block (the board says 5 %, rule A1 says 10 %).

Stories 06-01 and 06-05 rest on no open question; 06-04 has only its commission line open. Story 06-01 adds no module: it can start as soon as the human says go, before the `shelf` boundary is approved (only 06-06 needs it).
