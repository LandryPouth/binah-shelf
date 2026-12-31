# Plan — Story 15-16

## Implementation Context

- Execution mode: **`STRICT`**. Risk: **medium to high**. A new admin write route that joins two books for every reader, under the lock that every stock write takes. No money, no personal data. TDD for the link, the refusals, the lifted removal and the crossings.
- **No migration.** 15-12 already has the enum value `OWNER`, its rank `0` in `binah_title_pairs`, the triggers that read it and the TypeScript that weighs it (its plan, « Size »). `AuditEntry.action` is a text whose CHECK accepts `TITLE_ALIAS_ADDED`; `BookTitleAlias_open_source_ref` asks nothing of `OWNER`. A migration in this story's diff is a sign that something was missed in 15-12.
- Starts from 15-12's final code: read `title-aliases.ts`, `title-alias-removal.controller.ts` and `works.ts` there, not here.
- One review of the code, then passes until two in a row without P0/P1 (STRICT).

## Decisions

### The link, `linkTitles(tx, slug, otherSlug)`

In the caller's transaction:

1. read both printings, `lockWorks` (the author's key, 15-12), read them again;
2. refuse, 409 `TITLES_NOT_LINKABLE`: an author that names nobody or differs, languages not `fr` and `en`, one key, volumes; 409 `TITLE_ALREADY_JOINED`: either key has another partner. An unknown address is 404 `BOOK_NOT_FOUND`;
3. delete the other removed rows between the two keys, in both directions and in their two languages; write or lift the alias of each of the two printings: `OWNER`, `removedAt` and `removedBy` null, `createdAt` now, `linkedBookId` the other;
4. check that both now have one `workId`, else 409 `TITLES_NOT_LINKABLE`: the database's rule is the only judge.

- Already joined together: 204, nothing written, no journal line.
- The owner's word is a source of the alias, not a flag on the book: same table, same undo, same recomputation.
- `createAlias` never lowers an `OWNER` alias to another source.
- The route retries once when it crosses another write (`onceMoreIfCrossed(…, referenceDecided)`), as 15-12's removal does. No new lock and no new order: the author's key, then the aliases' rows (15-12, « Locks », rows 4 and 6).

### Alternatives refused

| Option | Why not |
|---|---|
| The owner typing the other title | A slip would link nothing, or the wrong book: picked in the catalogue instead. |
| Replacing a title's partner in one step | It separates two books without saying so. Remove first, then join. |
| A page of links to manage | The owner does almost nothing (decision 6); the mistake is seen on the book's page. |

### Assumptions

- Decision (owner, 2026-12-31): a link given by the owner alone is sure.
- Assumption (unconfirmed): the owner's link comes before the open sources', and lifts an earlier removal of the same two titles.
- Assumption (unconfirmed): a title that has a partner must be separated first; the owner's link never replaces one silently.

## Targets

### API

- `catalog/title-aliases/title-aliases.ts`: `linkTitles`; `titleCandidates`: the printings of the same `workAuthor` in the other of `fr` and `en`, one per `workKey` (the oldest), those the volumes refuse left out, `joinedWith` the title of their partner or null; by title, at most 100. `catalog/public/index.ts`.
- `listings/title-links.controller.ts` (new), beside `title-alias-removal.controller.ts`, `@Roles('ADMIN')`, so the second factor holds as for the removal and anyone else gets 404 (`RolesGuard`):
  - `GET /v1/admin/title-links/candidates?slug=`: `{ title, language, items: [{ slug, title, author, joinedWith }] }`; an empty list when the author names nobody or the language is not `fr` or `en`;
  - `POST /v1/admin/title-links` `{ slug, otherSlug }`: 204; the errors above; one journal line `TITLE_ALIAS_ADDED` (both books, both titles, the removals lifted).
- `admin/journal-kinds.ts` and `packages/shared/src/audit.ts`: `TITLE_ALIAS_ADDED: 'moderation'`.
- Then `pnpm run generate:api`.

### Web

- `components/catalog/book-titles.tsx`: for the admin it renders without any title too, with « Réunir avec un autre titre » unless a title `separates` (15-12's field); the removal's sentence.
- `components/catalog/join-titles.tsx` (new, loaded for the admin only): `Overlay` (drawer on a phone, window on a computer), the list in a `ScrollArea` at its edge, one `Button` per book, then `AlertOverlay`. Everything from `packages/ui`.
- `lib/title-aliases.ts`: the two calls, with the gate's refusals of `removeTitleAlias`.
- `messages/{fr,en}.json`: the spec's table and `journal.actions.TITLE_ALIAS_ADDED`; `lib/client-messages.ts` if needed.

### Not touched

`schema.prisma`, `prisma/`, the search, the requests, `cart/`, `orders/`.

## Test Plan

```bash
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/title-aliases.e2e-spec.ts
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/works.e2e-spec.ts
pnpm --filter @binah/web exec vitest run __tests__/title-aliases.test.tsx
binah-heavy ai-flow verify --story    # once, at the end
```

## Acceptance Traceability

| # | Criterion | Proof (to write) |
|---|---|---|
| 1 | two titles joined, journaled | `apps/api/test/title-aliases.e2e-spec.ts` |
| 2 | later links change nothing | `apps/api/test/title-links.e2e-spec.ts`, `title-aliases.e2e-spec.ts` |
| 3 | removed, then joined again | `apps/api/test/title-aliases.e2e-spec.ts`, `reader-requests.e2e-spec.ts` |
| 4 | what the route refuses | `apps/api/test/title-aliases.e2e-spec.ts` |
| 5 | who may do it | `apps/api/test/title-aliases.e2e-spec.ts`, `apps/web/__tests__/title-aliases.test.tsx` |
| 6 | writes that cross | `apps/api/test/works.e2e-spec.ts` |
| 7 | the list | `apps/api/test/title-aliases.e2e-spec.ts`, `apps/web/__tests__/title-aliases.test.tsx` |
| 8 | the removal's sentence | `apps/web/__tests__/title-aliases.test.tsx` |
| 9 | browser check | `tasks.md`, `## Result` |

## Situations for the review

1. The owner's link against a removal, another partner, a volume, the same instant as a removal.
2. The routes by hand: a seller, a signed-out reader, an admin without the second factor.
3. An alias a shop had typed, lifted to `OWNER`, then its shop withdraws: the pair stays.
4. A removal, a request opened again, then the link: the request, its answers and its message.
