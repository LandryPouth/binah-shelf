# Plan — Story 06-02

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + one migration (book reference fields, `Store.city`, `BookCondition` with five values and the `FAIR` → `ACCEPTABLE` data step, the publisher in the search text);
- `apps/api/src/catalog/{search.service,search.dto,search.controller}.ts` (filters, facets, sort), `apps/api/src/catalog/rayons.ts` (the fixed list);
- `packages/shared` (rayon and condition keys shared with the web, if the web needs the list without the API);
- `apps/api/test/search.e2e-spec.ts` (extended), `apps/api/test/migrations/condition-alignment.e2e-spec.ts` or the equivalent check on the test database;
- `apps/api/prisma/seed.ts`;
- `apps/web/app/(reader)/search/{page,filters,filters-drawer}.tsx`, `apps/web/lib/search.ts` (address ↔ filters);
- `apps/web/__tests__/search-filters.test.tsx`;
- `apps/web/messages/fr.json` (conditions: add `VERY_GOOD`, rename `FAIR`; rayons; filter labels);
- regenerated `apps/api/openapi.json` and `packages/openapi-client/src/schema.ts`.

Search anchors: 06-01's `search.service.ts`; `book.conditions` in `fr.json`; `packages/ui/src/components/{slider,checkbox,toggle-group,overlay,select}.tsx`.

Execution mode: `STRICT` (a migration that changes an enum used by existing rows). Scout pre-step: `no`.

Avoid: identity; the book page (06-03); the bars.

Validation focus:
- the enum migration on existing data (`FAIR` rows), up and down;
- facets computed with the *other* filters applied, from the same query;
- filter validation server-side (the web's state is never trusted);
- address round trip.

## Technical Notes

- Postgres cannot drop an enum value in place: create the new type, convert with a `CASE`, swap, drop the old one, in one migration file. Test it on a database with epic 01's seed before and after.
- Facets: one query per facet family is acceptable at the MVP's size (5 small `GROUP BY` over the filtered set without that family's filter). Measure against 06-01's latency criterion; record the numbers in `## Result`.
- `apps/web/lib/search.ts` owns the mapping between the address and the filter object, with a unit test both ways; the components never read `searchParams` themselves.

## Decisions

- **Five conditions, from the technical brief §5.4**, replacing epic 01's four. The brief is the written source; the mockup's filter shows the same five.
- **One migration for all the reference fields the epic reads.** Stories 06-03 and 06-04 display them without touching the schema, so only this story and 06-06 carry migrations.
- **No delivery or pickup filter** until delivery modes exist (vault rule *ui-no-fake-data*).

## Test Plan

- TDD for the filter validation and the facet counts (e2e on the test database, failing first).
- Migration test: run it on epic 01's data, assert the converted rows.
- Web: Vitest for the address mapping and the drawer count; `cdt` at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | migration keeps every row | `apps/api/test/migrations/condition-alignment.e2e-spec.ts::FAIR becomes ACCEPTABLE, defaults set` |
| 2 | filters and facets | `apps/api/test/search.e2e-spec.ts::conditions and price filter, facets keep the other filters` |
| 3 | rayon without q | `apps/api/test/search.e2e-spec.ts::rayon alone, nothing at all refused` |
| 4 | invalid filters | `apps/api/test/search.e2e-spec.ts::unknown condition and inverted price range refused` |
| 5 | sort | `apps/api/test/search.e2e-spec.ts::price-asc across pages` |
| 6 | address round trip | `apps/web/__tests__/search-filters.test.tsx::filters from and to the address`; `cdt` reload and back |
| 7 | mobile drawer count | `apps/web/__tests__/search-filters.test.tsx::drawer shows the count before applying`; `cdt` at 390 px |
| 8 | no result with filters | `apps/web/__tests__/search-filters.test.tsx::clear the filters from the empty state` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge and run the migration's down step (enum back to four values, `ACCEPTABLE` and `VERY_GOOD` rows → `FAIR` and `GOOD`, new columns dropped). Data entered in the new fields is lost on rollback; say so before running it on a shared database.
