# Plan — Story 15-16

## Implementation Context

- Execution mode: **`STRICT`**. Risk: **medium to high**. A new admin write route that joins two books for every reader, under the lock that every stock write takes. No money, no personal data. TDD for the link, the refusals, the lifted removal and the crossings.
- **No migration.** 15-12 already has the enum value `OWNER`, its rank `0` in `binah_title_pairs`, the triggers that read it and the TypeScript that weighs it (its plan, « Size »). `AuditEntry.action` is a text whose CHECK accepts `TITLE_ALIAS_ADDED`; `BookTitleAlias_open_source_ref` asks nothing of `OWNER`. A migration in this story's diff is a sign that something was missed in 15-12.
- Starts from 15-12's final code: read `title-aliases.ts`, `title-alias-removal.controller.ts` and `works.ts` there, not here.
- One review of the code, then passes until two in a row without P0/P1 (STRICT).

## Decisions

- **The owner's link skips the volume and number rule** (15-12's review, P3-3; 01/01/2027). It replaces « volumes that agree » in the spec's Behaviour, « of another volume » in criterion 4 and the volumes of criterion 7. Step 3 below loses « volumes », and the list has no volume or number filter.
- **One migration after all**, against « No migration » above: `binah_title_pairs` applied `binah_title_volume` and `binah_title_digits` to every link, the owner's included, so the database would have refused what the spec accepts. `20270101000100_owner_link_any_volume` replaces the function; only a pair whose best link is the owner's skips the two tests. No column, no table lock; rollback in `prisma/rollbacks/`. It replaces the « No migration » of Implementation Context and « Not touched: `prisma/` » below; the recomputation of `test/fixtures/stock-summary.ts` states the same exemption.
- `linkTitles` writes the two alias rows itself (`INSERT … ON CONFLICT`): `createAlias` lifts no removal.
- The journal line's subject is the alias of the printing at `slug`; its `after` holds both books and titles, the other alias, and the removals lifted and earlier links removed when there are any.
- The list's `language` is that of the printing at `slug`; the page names the other one. An address is read up to 200 characters (a slug and its suffix pass 100).
- The confirmation opens over the list, which stays open: « Annuler » comes back to the book picked.
- Criterion 3's requests are tested in `test/one-book-two-titles.e2e-spec.ts` (its fixtures), not in `reader-requests.e2e-spec.ts`.
- Review 1: « the owner's other links of either title » (step 4) includes a row on a third book that points at a printing of either, whatever that book's author, or the kept title, was corrected to since; its author's key is locked with the others, before any write. A row there whose title still names another title of the author stays: it is that title's link.
- Review 1: `joinable` and the join's routes read the title, not only the printing the page's language chose: one in neither French nor English stands for its title's oldest printing in one of them. It replaces « the printing at the page's `slug` » below.

### The link, `linkTitles(tx, slug, otherSlug)`

In the caller's transaction:

1. read both printings, `lockWorks` (the author's key, 15-12), read them again;
2. already joined by the owner (both have one `workId` and a live `OWNER` alias joins their two keys): 204, nothing written, no journal line. This test comes before the refusals, so two printings of one key without such a link still get 409;
3. refuse, 409 `TITLES_NOT_LINKABLE`: an author that names nobody or differs, languages not `fr` and `en`, one key, volumes; 409 `TITLE_ALREADY_JOINED`: either key has a partner **other than the other one** (two titles joined by shops or a source pass, and get the owner's link). An unknown address is 404 `BOOK_NOT_FOUND`;
4. delete the other removed rows between the two keys, in both directions and in their two languages; delete every other live `OWNER` alias joining either key to a third one, in either direction (left by a pair that had ended: two owner links rank by date, so the older one would take the place back once its title counts again; its claims and vouchers go with it); write or lift the alias of each of the two printings: `OWNER`, `removedAt` and `removedBy` null, `createdAt` now, `linkedBookId` the other;
5. check that both now have one `workId`, else 409 `TITLES_NOT_LINKABLE`: the database's rule is the only judge.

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
- Assumption (unconfirmed): joining removes the owner's earlier links of either title to a third one: the newest word wins.
- Assumption (unconfirmed): the list has no limit; the button shows only on a French or English title with a compared author.

## Targets

### API

- `catalog/title-aliases/title-aliases.ts`: `linkTitles`; `titleCandidates`: the printings of the same `workAuthor` in the other of `fr` and `en`, the book's own `workId` left out, one per `workKey` (the oldest), those the volumes or the numbers refuse left out, `joinedWith` the title of their partner or null; by title; **no limit**: one author's titles, read by `Book_workAuthor_idx` (15-12). `catalog/public/index.ts`.
  - The volume rule is `binah_title_volume`. The rule on numbers is inside `binah_title_pairs`, so this query writes the same expression a second time (a function, if 15-12 made one, is used instead; this story adds no migration). A test runs the pairs of 15-12's criterion 5 through the list and through `linkTitles` and asks the same answer.
- `catalog/books.service.ts`, `catalog/book-page.dto.ts`: `BookPageDto.joinable`, true when the printing at the page's `slug` is in `fr` or `en` and has a `workAuthor`.
- `listings/title-links.controller.ts` (new), beside `title-alias-removal.controller.ts`, `@Roles('ADMIN')`, so the second factor holds as for the removal and anyone else gets 404 (`RolesGuard`):
  - `GET /v1/admin/title-links/candidates?slug=`: `{ title, language, items: [{ slug, title, author, joinedWith }] }`; an empty list when the author names nobody or the language is not `fr` or `en`; an unknown address is 404 `BOOK_NOT_FOUND`;
  - `POST /v1/admin/title-links` `{ slug, otherSlug }`: 204; the errors above; one journal line `TITLE_ALIAS_ADDED` (both books, both titles, the removals lifted).
- `admin/journal-kinds.ts` and `packages/shared/src/audit.ts`: `TITLE_ALIAS_ADDED: 'moderation'`.
- Then `pnpm run generate:api`.

### Web

- `components/catalog/book-titles.tsx`: for the admin it renders without any title too, with « Réunir avec un autre titre » when `book.joinable` and no title `separates` (15-12's field); the removal's sentence.
- `components/catalog/join-titles.tsx` (new, loaded for the admin only): `Overlay` (drawer on a phone, window on a computer), the list in a `ScrollArea` at its edge, one `Button` per book, then `AlertOverlay`; the list's loading and failed states. Everything from `packages/ui`.
- `lib/title-aliases.ts`: the two calls, with the gate's refusals of `removeTitleAlias`.
- `messages/{fr,en}.json`: the spec's table and `journal.actions.TITLE_ALIAS_ADDED`; `lib/client-messages.ts` if needed.

### Not touched

`schema.prisma`, `prisma/`, the search, the requests, `cart/`, `orders/`.

## Test Plan

```bash
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/title-aliases.e2e-spec.ts
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/works.e2e-spec.ts
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/title-links.e2e-spec.ts test/reader-requests.e2e-spec.ts test/books.e2e-spec.ts
pnpm --filter @binah/web exec vitest run __tests__/title-aliases.test.tsx
binah-heavy ai-flow verify --story    # once, at the end
```

## Acceptance Traceability

Each proof is `file::test`.

| # | Criterion | Proof |
|---|---|---|
| 1 | two titles joined, journaled | `apps/api/test/title-aliases.e2e-spec.ts::criterion 1: picked in the list and confirmed…`; `apps/web/__tests__/title-aliases.test.tsx::criterion 1: picked, then confirmed with both titles…` |
| 2 | later links change nothing | `apps/api/test/title-aliases.e2e-spec.ts::criterion 2: the owner’s link stays…`, `::criterion 2: an earlier link of the owner’s…`; `apps/api/test/title-links.e2e-spec.ts::story 15-16: a source that answers after the owner’s link…` |
| 3 | removed, then joined again | `apps/api/test/title-aliases.e2e-spec.ts::criterion 3: removed, then joined again…`; `apps/api/test/one-book-two-titles.e2e-spec.ts::story 15-16 criterion 3: joined again…`, `::story 15-16 criterion 3: a shop that answered again…` |
| 4 | what the route refuses | `apps/api/test/title-aliases.e2e-spec.ts::criterion 4: another author…`, `::criterion 4: joined by the owner already…` |
| 5 | who may do it | `apps/api/test/title-aliases.e2e-spec.ts::criterion 5: a reader, a seller or nobody: 404…`; `apps/web/__tests__/title-aliases.test.tsx::criteria 5 and 7: the button on the admin's page only…`, `::no book, a failed read, no second factor…`; `apps/web/__tests__/book-page.test.tsx::story 15-16: the page gives an admin…` |
| 6 | writes that cross | `apps/api/test/works.e2e-spec.ts::story 15-16 (criterion 6), twenty rounds…`, `::story 15-16: the owner’s join takes the author’s key…`, `::story 15-16: a join that loses a deadlock runs again…` |
| 7 | the list, and where the button shows | `apps/api/test/title-aliases.e2e-spec.ts::criterion 7: the author’s books in the other language…`, `::criterion 7: nothing to list…`, `::criterion 7: every title of an author who has 500`, `::the owner joins titles of another volume, or with other numbers`, `::a French title whose oldest printing has no language…`; `apps/api/test/books.e2e-spec.ts::story 15-16: `joinable`…`; `apps/web/__tests__/title-aliases.test.tsx::the list, read on opening…`, `::no book, a failed read…`, `::criteria 5 and 7…` |
| 8 | the removal's sentence | `apps/web/__tests__/title-aliases.test.tsx::criterion 8: removing a pair says…` |
| 9 | browser check | `tasks.md`, `## Result` |

The volume rule's exemption, in the database: `apps/api/test/migrations/one-book-two-titles.e2e-spec.ts::20270101000100_owner_link_any_volume…`, `apps/api/test/works.e2e-spec.ts::story 15-16: only the owner’s link joins titles of another volume…`.

## Situations for the review

1. The owner's link against a removal, another partner, a volume, the same instant as a removal.
2. The routes by hand: a seller, a signed-out reader, an admin without the second factor.
3. An alias a shop had typed, lifted to `OWNER`, then its shop withdraws: the pair stays.
4. A removal, a request opened again, then the link: the request, its answers and its message.
5. Two owner links: a pair ended by a wrong language, another title joined, the language corrected back.
6. One title in two languages (« Deep Work »): its list, its button, the route by hand.

## Review findings

### Spec review

31/12/2026, one independent reviewer, against 15-11's code.

- [x] P2. A title in both languages listed itself. The book's own work is left out: criterion 7.
- [x] P2. « Already joined, 204 » lost the owner's word when shops joined the two meanwhile. 204 only for the owner's own link, tested before the refusals: criterion 4.
- [x] P2. An older owner link could take the place back from a newer one. Joining removes the owner's other links of either title: criterion 2, step 4.
- [x] P2. A wrong join sends messages that cannot be taken back. The confirmation says so; a request opened again and found sends one new message: criterion 3.
- [x] P2. The web does not know the second factor on the book page. Criterion 5 says what that admin sees.
- [x] P2. The button showed where nothing can be joined. French or English title with a compared author only (`joinable`); the unknown language is a known limit.
- [x] P3. « At most 100 » cut the list without saying. No limit.
- [x] P3. No sentence for the list loading or failing; unknown address on the list route. Added.
- [x] P3. The rule on numbers had no function for the list. Written twice, one test over both.
- [x] P3. « Then two results » was false with a third link waiting. « No other sure link ».
- [x] P3. A shop answering again overwrites its hidden answer (`requestAnswer.upsert`). Said in criterion 3.

### Round 1 — PASS (spec and behaviour)

- [x] P2-1. An earlier owner link could take the place back: its row on the third book survived a correction of that book's author, or of the kept title. Joining now takes away a row elsewhere that points at either title (`otherOwnerLinks`), that book's author's key locked before any write. The kept title corrected alone keeps its own row, so the join is still 409 « already joined »: the old row only stayed behind when the third title was corrected too.
- [x] P3-1. The web read every 409 as « refused »: `REFERENCE_DECIDED` is a failure to try again.
- [x] P3-2. A refused join read the list again, not the page.
- [x] P3-3. `joinable` followed the printing chosen for the locale: no button on `/en` for a French title whose oldest printing is in no paired language.
- [x] P3-4. The header of `title-aliases.ts` still said a removal separates two titles « for good ».
- [x] P3-5. `title-links.e2e-spec.ts`: `aliasesOf` sorted by date only, which ties within one transaction.
- [x] P3-6. After a join or a removal the keyboard's focus was lost.
- [x] P3-7. No test held the author rule alone.

### Round 2 — PASS

- [x] P3-1. `otherOwnerLinks`: an old owner link can still take the place back in two rare cases. A line in the spec's « Known limits »; no code, no migration.
- [~] P3-2. A NUL character in an address gives 500 on both new routes, and already on the public `/v1/books/a%00b`: app-wide and older than this story. No code here.
- [x] P3-3. The picked button was disabled as the confirmation closed, so a refused or failed join left the focus on the page's top.
- [x] P3-4. The removal controller's comment says « separated until the owner joins them again ».
- [x] P3-5. The browser check was ticked while criterion 9 was open.
- [x] P3-6. After the last title's removal the focus could land on an empty group: the page's title takes it.
- [x] P3-7. By hand, the address of a printing in another or no language counts as its title: said in the spec.
