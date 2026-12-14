# Plan — Story 10-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`Idea`, CHECKs) and its rollback file;
- `apps/api/src/support/{support.module,ideas.controller,admin-ideas.controller,ideas.service,ideas.dto,idea-deletion.hook}.ts`, `apps/api/src/support/public/index.ts`, `apps/api/src/app.module.ts`;
- `packages/shared/src/ideas.ts` (`IDEA_RULES`) + its equality spec with the API;
- `.dependency-cruiser.cjs` (`support-boundaries`, `support-public-only`), `apps/api/src/support/idea-writes.spec.ts`;
- `apps/api/test/ideas.e2e-spec.ts`;
- `apps/web/app/(reader)/help/page.tsx`, `apps/web/components/help/*`, `apps/web/app/(admin)/admin/ideas/page.tsx`, `apps/web/components/admin/{admin-nav-links,ideas-list}.tsx`, `apps/web/lib/ideas.ts`, `apps/web/messages/fr.json` (`help`, `ideas`, `adminDesk.ideas`);
- `apps/web/__tests__/help-page.test.tsx`, `apps/web/__tests__/admin-ideas.test.tsx`;
- regenerated OpenAPI files.

Search anchors: `PlaceholderPage page="help"`, `AdminNavLinks`, `CallbackRequestsController` (admin route shape), `AccountDeletionHooks`, `shelf.module.ts`, `keep-heart.tsx` (sign-in modal from a signed-out action), `inventory-writes.spec.ts`.

Execution mode: `STRICT` (new module, new public write endpoint, migration, admin route). Scout pre-step: `no`.

Avoid: `apps/web/app/(reader)/books/**`, `apps/api/src/{cart,orders}/**`, shop delivery files (epic 07 in parallel).

Validation focus:
- only signed-in accounts write, only admins read;
- the daily limit is enforced server-side;
- no private data of the author reaches the admin list beyond first name and initial;
- the FAQ never contradicts a rule.

## Technical Notes

- Daily limit: count the account's ideas since 00:00 Africa/Douala inside the insert's transaction, under an advisory lock per account (pattern of `shelf`).
- The near-duplicate rule (same text within 60 s) is checked in the same transaction and answers the existing row.
- Contacts are read on the server (`process.env` in a server component) and passed as props, never as `NEXT_PUBLIC_*`.
- The admin tabs: `AdminNavLinks` takes a list `{ key, href, label, count? }`, so each later story adds one entry.

## Decisions

- Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decisions 1–4 confirmed: signed-in accounts only, at most 5 ideas a day; no reply, the owner marks an idea « Lue »; the FAQ is static in `fr.json` and `en.json`, with a « Libraires » section; `/help` offers WhatsApp and a call, hours read from env, no « Être rappelé ».

- **Ideas live in a new `support` module**, not in `admin`: the write route is public (any signed-in account), and `admin` stays the place of `@Roles('ADMIN')` routes over other domains. The admin read is in `support` too, as it reads only its own table.
- **The FAQ is static**: no table, no admin screen. A change is a code change (pending the owner's decision 3).
- **Ideas are not « À traiter »**: nothing makes the owner answer them, so they never inflate the queue he works through (solo owner).
- **The 5 a day is the 14-03 per-account limit** (`perUserIdea`: 24 h rolling, `IDEA_ACCOUNT_LIMIT`, dev and test only), as the 13/12 update says: the API answers 429 `RATE_LIMITED`, and `IDEA_LIMIT` is the web's message key (`ideas.errors.IDEA_LIMIT`). Every attempt counts, a refused one too; the count lives in memory per instance, like every 14-03 limit (a restart forgets it). Rejected: a count of today's rows (a second rule for the same thing).
- **Validation answers `VALIDATION_FAILED`**, the project's existing code for the spec's « VALIDATION ». The text is tidied (spaces collapsed, at most one blank line, trimmed) by the shared `tidyIdeaText` before its 10–1 000 check, on the web and in the API; the database holds the same bounds as a CHECK.
- **Two identical texts within 60 s from one account make one row**: under a per-account advisory lock, the second answers 201 with the first's id (the spec's double tap).
- **`role` is the `Role` enum read from the database at sending** (an ADMIN who sends is stored as ADMIN, « équipe » on the desk); `locale` is `User.locale` at sending, shown as « en français » / « en anglais »; the text is never translated.
- **The desk lists every unread idea, then the 100 newest read ones**: unread ideas are never hidden by a page size; old read ones stop mattering.
- **The tab count is read by the admin layout** (`lib/ideas-server.ts`, as the seller layout reads « Colis »), before the gate: a visitor who is not an admin gets 403 and no count. « Marquer lue » refreshes the router, which reads it again.
- **Contacts**: `SUPPORT_WHATSAPP` and `SUPPORT_PHONE` count only as 8–15 digits (`+`, spaces, dots and dashes allowed); `SUPPORT_HOURS` only as `8-20`, so each language words the hours itself (« 8 h – 20 h, 7 j / 7 » / « 8:00 – 20:00, 7 days a week »). Anything else reads as missing: « Contact bientôt disponible », no link.
- **FAQ written from the business rules**, not the board's figures: no « Réponse moyenne : 12 min », no delivery price range, no « #150# »; payment, the 4-digit code and a dispute say « Bientôt » until epics 08 and 09 update them. The board's « Chercher » field is left out (spec); its « Libraires » column links to `#libraires`.
- **Accordion** added to `packages/ui` by hand from the shadcn source (radix `Accordion`), the CLI's registry being unreachable from the run.

- Review 10-01 round 1 (fixes): the idea cap is the 14-03 per-account limit as built: it counts every attempt (a refused 400 and a folded duplicate spend a try too, since the throttler runs before the handler), over a rolling 24 h window rather than the calendar day, kept in memory (reset on API restart, one count per instance). Accepted: a client blocks short and long texts before sending, so a normal author never hits it early; a per-route exemption would add a second counting path for no real gain.
- Review 10-01 round 1 (fixes): without `SUPPORT_WHATSAPP` the contact block reads « Contact bientôt disponible » with no link, a phone alone included (criterion 2 as written). « Appeler » carries the hours too. A number counts only in international form (leading `+`).
- Review 10-01 round 1 (fixes): a per-account 429 names its limit (`error.details.limit`, set by `UserThrottlerGuard`); the web shows « 5 idées par jour » only for `perUserIdea`, any other 429 reads « Réessayez dans un instant ». The tab count reads `GET /v1/admin/ideas/unread-count` (a `count()`); the list shows at most 200 unread, its `unreadCount` still the full count.

## Security Questions (for the STRICT review)

- Who may act: any signed-in account sends; only `ADMIN` reads and marks read.
- Hostile input: the text (length, trimmed, rendered as text), `page` (path only, ≤ 200, no host), the `id` (`ParseUUIDPipe`).
- Private data: the admin sees first name and initial and role, never the email or phone. Nothing of the text goes to logs.
- Proof: criteria 3–8 as e2e on the real test database, with a reader, a seller, an admin and a signed-out client.

## Test Plan

- e2e `ideas.e2e-spec.ts`: send, limits, roles, read, deletion hook.
- Unit: `IDEA_RULES` shared ↔ API equality; `idea-writes.spec.ts`.
- Web: help page (accordion, contacts present or missing, signed-out send), admin ideas list.
- Browser (`cdt`): `/help` and `/admin/ideas` at 390 px and 1440 px with existing test accounts.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | FAQ opens, WhatsApp link | `apps/web/__tests__/help-page.test.tsx::faq answer opens and whatsapp link uses the env number` |
| 2 | contacts missing | `apps/web/__tests__/help-page.test.tsx::no contact links without env` |
| 3 | idea saved | `apps/api/test/ideas.e2e-spec.ts::reader sends an idea` |
| 4 | bounds and daily limit | `apps/api/test/ideas.e2e-spec.ts::refuses short, long and sixth idea` |
| 5 | signed out | `apps/api/test/ideas.e2e-spec.ts::signed out gets 401`; `apps/web/__tests__/help-page.test.tsx::signed out send opens sign-in` |
| 6 | non-admin refused | `apps/api/test/ideas.e2e-spec.ts::reader and seller cannot read or mark` |
| 7 | admin list and read | `apps/api/test/ideas.e2e-spec.ts::admin lists unread first and marks read once`; `apps/web/__tests__/admin-ideas.test.tsx::tab count and rows` |
| 8 | account deletion | `apps/api/test/ideas.e2e-spec.ts::deleted author keeps the idea anonymous` |
| 9 | both widths | browser check with `cdt` at 390 px and 1440 px (outside verify) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file in one transaction (`psql -1`): it drops `Idea` and deletes the migration's `_prisma_migrations` row. Ideas sent are lost.

## Review findings

### Round 1 — PASS (security, spec, tests)
- [x] P2 apps/web/components/help/help-page.tsx:80-118 — criterion 2 not held: phone set + WhatsApp unset shows « Appeler » instead of « Contact bientôt disponible »; test narrowed to "nor a phone" — fix: no SUPPORT_WHATSAPP → « Contact bientôt disponible » and no link (per criterion), test with phone set and WhatsApp unset
- [x] P2 apps/web/components/help/help-page.tsx:85-103 — hours missing next to « Appeler » — fix: show hours in the call column (or section header), test it
- [x] P3 apps/api/src/common/throttler/per-user-limits.ts:26-30 — cap counts attempts (400s, folded duplicates), rolling 24 h, in memory — fix: record in Decisions; make a folded duplicate not cost a token if simple
- [x] P3 apps/web/lib/ideas.ts:25 — any 429 (global per-IP throttler too) shows « 5 idées » — fix: show it only for the per-user limit, generic message otherwise, test
- [x] P3 apps/web/lib/ideas-server.ts:10 + apps/api/src/support/ideas.service.ts:52-53 — tab count fetches the whole unread list on every admin page — fix: count-only query (or take-limited list + count()), test
- [x] P3 apps/web/lib/support-contact.ts:14-18,33-34 — local-format numbers give wrong-country wa.me / tel: links — fix: require leading + (or 237 prefix), test
- [x] P3 spec.md criterion wording — `VALIDATION`/`IDEA_LIMIT` stale vs the 13/12 update — fix: reword criterion text to VALIDATION_FAILED / RATE_LIMITED (message key IDEA_LIMIT)
