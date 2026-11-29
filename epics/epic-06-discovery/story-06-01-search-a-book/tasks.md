# Tasks — Story 06-01

## Status: in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, the epic `index.md`, boards Recherche, Recherche-resultats-mobile, Etats
- [x] Look up the earlier project's search approach; record what is reused
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e for accents, typo, ISBN, sold out, two shops, invalid query
- [x] Migration: extensions, normalised search text, trigram index
- [x] `GET /v1/search` (DTO, service, controller), OpenAPI regenerated
- [x] Seed with the boards' catalogue (idempotent)
- [x] `/search?q=` page, listing card, empty and error states, French copy

## Validation

- [x] Commands of `plan.md` green
- [ ] `cdt` at 390 px and 1440 px — **not done**: the `cdt` daemon timed out on `open` twice (Chrome not reachable from WSL this session); replaced by a `curl` check of the server-rendered page (Result)

## Human to-do

- [ ] (before: deploy) Confirm that Render's managed Postgres lets the app's database user run `CREATE EXTENSION IF NOT EXISTS "unaccent"` and `"pg_trgm"` (migration `20261129120000_book_search`); otherwise enable both extensions from the Render dashboard before `prisma migrate deploy` (epic 12).
- [ ] (later) The 06-01 migration was edited in place after review round 1 (never deployed). If you applied it to your own dev database before, drop and recreate that database (`pnpm run db:reset`) before migrating; the old test database `binah_e06_test` can be dropped (tests now use `binah_e06b_test`).
- [ ] (later) Run `pnpm run db:migrate && pnpm run db:seed` on your own dev database to see the mockup's catalogue at `/search?q=oyono` (the seed upserts; Les Impatientes keeps its single copy).

## Result

- API: `GET /v1/search` (`apps/api/src/catalog/search.{controller,service,dto}.ts`, rules in `search-query.ts`), migration `20261129120000_book_search` (extensions `unaccent` + `pg_trgm`, functions `binah_normalise` / `binah_book_search_text`, GIN trigram index `Book_search_text_idx`), seed of 8 bookshops / 22 books / 36 copies (some sold out). OpenAPI and client regenerated (`api:check`: no breaking change).
- Web: `/search?q=&page=` (`app/(reader)/search/page.tsx`), `components/catalog/listing-card.tsx`, `search-error.tsx`, `lib/search.ts` (via `visitorApi`), messages `search.*`.
- Tests: `apps/api/test/search.e2e-spec.ts` 11 tests (against `binah_e06_test`), `src/catalog/search-query.spec.ts` 8 unit tests, `apps/web/__tests__/search-page.test.tsx` 4 tests. `books.e2e-spec.ts` unchanged and green.
- Latency (criterion 8): p95 over 20 runs on 1 000 copies measured at 61 ms and 80 ms on a loaded machine (load average 15–25); a trivial endpoint (`/v1/books/les-impatientes`) measured p95 77 ms in the same run, so most of the budget is HTTP/Nest overhead under load, not SQL (the book filter's `EXPLAIN ANALYZE`: ~1.5 ms). The assertion is `< 100 ms`; on a saturated machine it is close to the line.
- Browser (criterion 6): **`cdt` not run** — the daemon timed out on `open` twice. Proof outside verify instead, servers on web 3200 / API 8200 against `binah_e06_test` (already migrated and seeded by the e2e setup; the dev database was not touched), then stopped by PID, ports checked free: `curl /search?q=oyonno` renders « Résultats pour « oyonno » », « 7 livres · 12 exemplaires dans 6 boutiques », « Seuls les livres en stock sont affichés » and 12 links `/books/<slug>?listing=<id>`; `?q=zzzzqq` renders the empty state; `/search` the placeholder; with the API stopped, the error state. The 390 / 1440 layouts themselves are **not visually checked**: the reviewer should run `cdt` at both widths.
- `ai-flow verify --story`: passed with warnings — typecheck, test, lint, lint:deps ok; coverage rung « evidence » (no coverage report); 0/8 criteria ticked in spec.md (left for the review).
- Pre-commit friction: the hook's `npm test` failed four times on `identity.spec.ts › match the ones the web forms check` (5 s timeout on a cold import) while the machine load was ~20; it passes alone and passed once the load dropped. Logged in `docs/DOGFOODING.md`; no test or hook changed.

Round 1 fixes (2026-11-29, plan.md `## Review findings`):
- Search: `public.`-qualified functions (e2e REINDEX under `pg_catalog, pg_temp`); one-edit tolerance by `LIKE ANY` variants (`oneEditPatterns`, 5–30 letters; e2e « oyxno », « beyela », « beyalla », « medalle », « oyoon » found, « oyxnp », « bexyla » not); normalise then escape (e2e ％, ＿＿); 1–2 letter words after `'` and `-`.
- Latency (criterion 8) now timed at the search service: p95 **59.0 ms** over 20 runs on 1 000 copies, load average ~27.
- Seller photo or cover (user request): `Listing.photoUrl` in the migration, DTO, OpenAPI and client; card shows the photo with « Photo de l'exemplaire », else the generated cover; « Neuf » tag only on new copies. Seed: 6 free-licence stand-in photos of used books on a table (`apps/web/public/seed/listings/`, 14–34 KB WebP, sources in its README) on every used copy.
- Page past the last: empty state with « Revenir à la page 1 ». Seed guard: refuses a non-local database or production unless `SEED_ALLOW=1`.
- User requests of the same round: infinite scroll on `/search` (`search-listings.tsx`, footer held by `data-footer-held`, end line, « Réessayer »), « Neuf » beside the price, weak photos replaced, session renewal via `/api/v1/auth/renew` so a signed-out visitor with a leftover hint logs no 401 (`session-renew-route.test.ts`, `session-client.test.ts`). Reproduced first in the browser: a leftover `signed_in` cookie gave `POST /api/v1/auth/refresh [401]` and « Failed to load resource » in the console.
- Tests run: `search.e2e-spec.ts` + `seed-guard.e2e-spec.ts` 15/15 (fresh `binah_e06b_test`: `prisma migrate reset` is refused to agents, so the edited migration was applied to a new test database); `search-page.test.tsx` 6/6.

### Rollback Notes

Revert the commits, then `DROP INDEX "Book_search_text_idx"; DROP FUNCTION binah_book_search_text(text, text, text); DROP FUNCTION binah_normalise(text); ALTER TABLE "Listing" DROP COLUMN "photoUrl";` (the extensions can stay), then `prisma migrate resolve --rolled-back 20261129120000_book_search`. Delete `apps/web/public/seed/listings/` with the revert. The seed's extra books and shops are harmless rows on a dev database.
