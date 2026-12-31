# Tasks — Story 06-01

## Status: done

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
- [x] `cdt` at 390 px and 1440 px — done in rounds 2 and 3 (Result); the first attempt had failed on the daemon

## Human to-do

- [x] (before: deploy) Confirm that Render's managed Postgres lets the app's database user run `CREATE EXTENSION IF NOT EXISTS "unaccent"` and `"pg_trgm"` (migration `20261129120000_book_search`); otherwise enable both extensions from the Render dashboard before `prisma migrate deploy` (epic 12). — obsolete (30/12/2026) : la base est chez Neon (`render.yaml` ne déclare aucune base, `DATABASE_URL` est `sync: false`).
- [ ] (before: later) The 06-01 migration was edited in place after review round 1 (never deployed). If you applied it to your own dev database before, drop and recreate that database (`pnpm run db:reset`) before migrating; edited again in round 3 (CHECK and `public.` functions): recreate it once more. The old test databases `binah_e06_test`, `binah_e06b_test`, `binah_e06c_test` and the preview database `binah_e06_preview` can be dropped (tests now use `binah_e06d_test`, set in your local `apps/api/.env`).
- [ ] (before: later) Run `pnpm run db:migrate && pnpm run db:seed` on your own dev database to see the mockup's catalogue at `/search?q=oyono` (the seed upserts; Les Impatientes keeps its single copy).

- [ ] (before: deploy) Confirm the platform's Cloudinary cloud name and set `CLOUDINARY_CLOUD_NAME` in the API's environment (a value exists in your local `.env`, none in the repository): unset, no seller photo is shown. Optionally pin it in the CHECK `Listing_photoUrl_allowed` with a one-line migration (epic 04).
- [ ] (before: later) Seeding a production database now needs `SEED_ALLOW_PRODUCTION=1`, separate from `SEED_ALLOW=1`.

## Result

- API: `GET /v1/search` (`apps/api/src/catalog/search.{controller,service,dto}.ts`, rules in `search-query.ts`), migration `20261129120000_book_search` (extensions `unaccent` + `pg_trgm`, functions `binah_normalise` / `binah_book_search_text`, stored generated columns `Book.searchText` / `Book.searchTitle` with the GIN trigram index `Book_searchText_idx` since round 2, `Listing.photoUrl` with its allow-list CHECK), seed of 8 bookshops / 22 books / 36 copies (some sold out). OpenAPI and client regenerated (`api:check`: no breaking change).
- Web: `/search?q=&page=` (`app/(reader)/search/page.tsx`), `components/catalog/listing-card.tsx`, `search-error.tsx`, `lib/search.ts` (via `visitorApi`), messages `search.*`.
- Tests (after round 2): `apps/api/test/search.e2e-spec.ts` 14 tests and `seed-guard.e2e-spec.ts` (against `binah_e06c_test`), `src/catalog/search-query.spec.ts` 11 and `allowed-photo.spec.ts` 2 unit tests; web `search-page.test.tsx` 7, `search-listings.test.tsx` 9, `search-field.test.tsx` 3, `shell.test.tsx` (footer hold). `books.e2e-spec.ts` unchanged and green.
- Latency (criterion 8, first version, superseded by round 2 below): p95 over 20 runs on 1 000 copies measured at 61 ms and 80 ms on a loaded machine (load average 15–25); a trivial endpoint (`/v1/books/les-impatientes`) measured p95 77 ms in the same run, so most of the budget is HTTP/Nest overhead under load, not SQL (the book filter's `EXPLAIN ANALYZE`: ~1.5 ms). The assertion is `< 100 ms`; on a saturated machine it is close to the line.
- Browser (criterion 6, first version; done with `cdt` in round 2 below): **`cdt` not run** — the daemon timed out on `open` twice. Proof outside verify instead, servers on web 3200 / API 8200 against `binah_e06_test` (already migrated and seeded by the e2e setup; the dev database was not touched), then stopped by PID, ports checked free: `curl /search?q=oyonno` renders « Résultats pour « oyonno » », « 7 livres · 12 exemplaires dans 6 boutiques », « Seuls les livres en stock sont affichés » and 12 links `/books/<slug>?listing=<id>`; `?q=zzzzqq` renders the empty state; `/search` the placeholder; with the API stopped, the error state. The 390 / 1440 layouts themselves are **not visually checked**: the reviewer should run `cdt` at both widths.
- `ai-flow verify --story`: passed with warnings — typecheck, test, lint, lint:deps ok; coverage rung « evidence » (no coverage report); 0/8 criteria ticked in spec.md (left for the review).
- Pre-commit friction: the hook's `npm test` failed four times on `identity.spec.ts › match the ones the web forms check` (5 s timeout on a cold import) while the machine load was ~20; it passes alone and passed once the load dropped. Logged in `docs/DOGFOODING.md`; no test or hook changed.

Round 1 fixes (2026-11-29, plan.md `## Review findings`):
- Search: `public.`-qualified functions (e2e REINDEX under `pg_catalog, pg_temp`); one-edit tolerance by `LIKE ANY` variants (`oneEditPatterns`, 5–30 letters; e2e « oyxno », « beyela », « beyalla », « medalle », « oyoon » found, « oyxnp », « bexyla » not); normalise then escape (e2e ％, ＿＿); 1–2 letter words after `'` and `-`.
- Latency (criterion 8) now timed at the search service: p95 **59.0 ms** over 20 runs on 1 000 copies, load average ~27.
- Seller photo or cover (user request): `Listing.photoUrl` in the migration, DTO, OpenAPI and client; card shows the photo with « Photo de l'exemplaire », else the generated cover; « Neuf » tag only on new copies. Seed: 6 free-licence stand-in photos of used books on a table (`apps/web/public/seed/listings/`, 14–34 KB WebP, sources in its README) on every used copy.
- Page past the last: empty state with « Revenir à la page 1 ». Seed guard: refuses a non-local database or production unless `SEED_ALLOW=1`.
- User requests of the same round: infinite scroll on `/search` (`search-listings.tsx`, footer held by `data-footer-held`, end line, « Réessayer »), « Neuf » beside the price, weak photos replaced, session renewal via `/api/v1/auth/renew` so a signed-out visitor with a leftover hint logs no 401 (`session-renew-route.test.ts`, `session-client.test.ts`). Reproduced first in the browser: a leftover `signed_in` cookie gave `POST /api/v1/auth/refresh [401]` and « Failed to load resource » in the console.
- Tests run: `search.e2e-spec.ts` + `seed-guard.e2e-spec.ts` 15/15 (fresh `binah_e06b_test`: `prisma migrate reset` is refused to agents, so the edited migration was applied to a new test database); `search-page.test.tsx` 6/6.

Round 2 fixes (2026-11-30, plan.md `### Round 2`):
- Search at scale: stored generated columns `Book.searchText` / `searchTitle` with `Book_searchText_idx` on the stored text, patterns OR-ed (index-servable), two-anchor prefilter for typo words, `word_similarity` only for rank 3. **Latency (criterion 8)**, e2e on 20 000 books with a copy each, timed at the service, p95 of 20 runs per kind of word: first **43 / 64 / 26 ms** (5+ letters exact or one edit / 1–2 letters, « de » in a quarter of the titles, « a » / 3–4 letters) at load ~14; before the rework the same test measured 234 / 371 / 142 ms. The first full verify then failed on the 1–2 letter case at **134 ms** (load ~20, other sessions running): matches made narrow until the page and the rank computed once (plan.md Decisions), after which the e2e measured **39 / 63 / 35 ms** and **33 / 48 / 17 ms** at load ~19, and **43 / 64 / 44 ms** at load ~22 (the numbers are reported with the test: `--reporter=verbose`). The bound is unchanged; a machine loaded well past its cores can still push the broad case toward it.
- `photoUrl`: CHECK `Listing_photoUrl_allowed`, `allowedPhotoUrl` in the mapper, `referrerPolicy="no-referrer"`, OpenAPI description narrowed (client regenerated). Rollback deletes the `_prisma_migrations` row in the same transaction.
- Web: grid keyed on query and page (P1), polite live region, end line counting the copies shown and only from page 1, focus to the first new copy after « Réessayer » / « Voir la suite », « Voir la suite » without IntersectionObserver, footer hold only under `@media (scripting: enabled)` (no-JS links tested with `renderToString`), `new-tag` / `photo-tag` / `photo-chip` slots, alt « Photo d'un exemplaire », shared `focusRing`, trimmed `q` in the bar, renew route keeps `x-request-id` both ways (tested).
- One way back up (user, 2026-11-30): the footer's « Haut de page » removed (`ToTopButton`, `toTopLabel`, `footer.toTop`); the floating pill stays over the footer, drops into the tab bar's place on a phone, the colophon line keeps room for it.
- Stand-in photos: the CC BY 2.0 credits stay in `apps/web/public/seed/listings/README.md` (the dev seed never reaches production; seed guard).
- Tests run: API unit 14 (`search-query.spec.ts`, `allowed-photo.spec.ts`), `search.e2e-spec.ts` 14/14 on `binah_e06c_test`; web `search-page` 7, `search-listings` 9, `search-field` 3, `shell` 20, `session-renew-route` 4; `packages/ui` `site-footer.test.tsx` 13.
- Browser, `cdt`, web 3200 / API 8200 on a throwaway database (`binah_e06_preview2`, then `binah_e06_preview3`: migrated, seeded, 30 extra Oyono copies so the query has 42 results; both dropped after), servers stopped, ports checked free, tabs closed:
  - 1440 px, `/search?q=oyono`: 24 copies first, the 3 seller photos with « Photo de l'exemplaire » mixed with generated covers, one « Neuf » beside its price, outside the cover; photo `<img>` with `referrerpolicy=no-referrer`; bar field shows « oyono »; footer hidden while more can load; scrolled: 42 copies, live region « 18 exemplaires de plus. Vous avez vu les 42 exemplaires », end line « Vous avez vu les 42 exemplaires », then the footer; no horizontal scroll (scrollWidth 1435 < 1440); « ← Résultats précédents » from `?page=2` restarts the grid at page 1 (first title « Oyono, une lecture », 24 copies).
  - 390 px: mobile rows, « Photo » chip beside « État correct » on the 3 photo rows, no desktop tag, footer held then shown after 42 copies with the end line, scrollWidth 390.
  - Way back up at the end of the scroll: footer on, the footer has no « Haut de page », the pill visible (opacity 1) at 1440 px (y 828–876 of 900) and 390 px (y 772–820 of 844, the tab bar stepped aside), no footer link under it and every footer link the topmost element at its centre; on a phone it first sat over « Mes commandes », then over the colophon line: fixed by the drop into the tab bar's place and the colophon's room. Click: scrollY 0, focus on the h1 « Résultats pour « oyono » ».
  - No console error at either width.

Round 3 fixes (2026-11-30, plan.md `### Round 3`):
- Search: keyset continuation (`next` / `after=`, `400 INVALID_CURSOR`), `?page=` up to 1000; anchors ≥ 3 letters from 6 letters (swap anchor), the 5-letter limit proved and recorded; 2 s `statement_timeout` in a batch transaction (`503 SEARCH_TOO_SLOW`); `copyDetails` projection; bounds in `@binah/shared`.
- `photoUrl`: strict CHECK (our delivery type, charset, no `..`, 512), mapper pinned to `CLOUDINARY_CLOUD_NAME` and seed files only in development/test.
- Renew route: 5 s timeout, 502 `UPSTREAM_UNAVAILABLE`, `sec-fetch-site`. Seed guard: `SEED_ALLOW_PRODUCTION`, `host=` refused.
- Web: running-count announcements, « Retour » restores pages and position, visible loading line, buttons kept while loading, de-duplicated count and focus fallback, no-JS « Page suivante » only, bar bounded, 160 px room while the footer is held.
- Shell (user requests): round floating dock with the signet above the active icon, near-opaque glass everywhere (86–92 %, light hairline edge, `-webkit-` prefix, fallbacks), pill lowered only at the footer's end and by `translate`, footer `min-h-lvh`. Rule « Verre opaque » in `docs/design/ui-rules.md` and `tokens.md`.
- Latency (criterion 8), p95 of 20 runs on 20 000 books (5+ letters / 1–2 / six words / 3–4): with the batch transaction **59 / 77 / 52 / 42 ms** then **39 / 55 / 39 / 41 ms** at load ~16–19; an interactive transaction measured 62 / 122 / 130 / 59 against 34 / 50 / 48 / 27 without one (load ~25), so it was dropped. Bound unchanged (< 100 ms).
- Mutation checks (fix undone, tests red, fix restored): photo mapper + old CHECK, keyset, `set_config`, seed guard, renew route, swap anchor and n = 6 branch, same announcement text, no restore, no loading guard, buttons unmounted, raw count, no focus fallback, key on page only, tokens.css at HEAD (plan.md Round 3).
- Tests run: API unit 127, `search.e2e-spec.ts` + `seed-guard.e2e-spec.ts` on `binah_e06d_test` (photo, continuation, cursor refusal, 503, perf), web 180 (20 files), `packages/ui` 92, typecheck, lint 0 warnings.
- Browser, `cdt`, web 3200 / API 8200 on `binah_e06_preview4` (seeded + 70 Oyono copies, 82 results), started only for each check and stopped right after, ports checked free, database dropped, tab closed:
  - 1440 px: 24 → 48 → 72 → 82 copies, announced « 24 exemplaires de plus, 48 affichés », « …, 72 affichés », « 10 exemplaires de plus, 82 affichés. Vous avez vu les 82 exemplaires »; back from copy #61: 82 copies, scrollY 5305 restored; pill 828–876, no link covered, colophon clear; tab bar hidden; glass bar 90 % paper, pill 88 % surface, blur 20 px saturate 1.4, hairline edge; no console error; scrollWidth 1435.
  - 720 px: pill 828–876, no link covered, colophon clear.
  - 390 px: loading line visible under Slow 3G (`aria-busy`); while held, last row ends at 583, pill top 700, tab bar top 762 (main pb 160 px); at the end: footer fills 912 px of 844 (on `/search` and `/`), pill 772–820 (translated 72 px), nothing covered; tab bar focused: tab 760–828, pill 700–748; dock 16–374, round, 88 % surface, blur 20 px saturate 1.4; signet 8 × 13 px above the icon on Accueil (41–49), Chercher, Panier, Moi (310–318), all inside the straight edge (34–324), labels not clipped. Built CSS: the hold rule is under `@media (scripting: enabled)`.

### Rollback Notes

Revert the commits, then in one transaction: `DROP INDEX "Book_searchText_idx"; ALTER TABLE "Book" DROP COLUMN "searchText", DROP COLUMN "searchTitle"; DROP FUNCTION public.binah_book_search_text(text, text, text); DROP FUNCTION public.binah_normalise(text); ALTER TABLE "Listing" DROP COLUMN "photoUrl"; DELETE FROM "_prisma_migrations" WHERE migration_name = '20261129120000_book_search';` (the extensions can stay; `prisma migrate resolve --rolled-back` refuses an applied migration). Delete `apps/web/public/seed/listings/` with the revert; the revert also brings back the footer's « Haut de page ». The seed's extra books and shops are harmless rows on a dev database.
