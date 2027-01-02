# Tasks — Story 18-01

## Status: done

Mode **STRICT**. Nothing unmerged is needed.

## Pre-Implementation

- [x] Read `18-01-spec.md` (replaces the repository's spec), the plan, ORDER.md, bethl's `reliability-rules.ts` and its spec
- [x] `ai-flow harness preflight --story` (STRICT); check that cron key 23 and lock class 821 are still free

## Implementation

Tests first in each step.

- [x] 1. Pure rules: `reliability-rules`, `handover-rule`, `deadline-rule`
- [x] 2. Migration, down file, migration test; `reliability-writes.spec.ts`; the legal register
- [x] 3. Bad faith: column, DTO, `decisionOf`, journal, API tests
- [x] 4. The read functions of `orders`, `disputes`, `moderation`, `listings` (`storeId`), and the boundaries
- [x] 5. The job, step by step: AC 4, 7, 2, 8, 9, 10, 11
- [x] 6. The two routes: AC 1, 3, 5, 6; the deletion hook: AC 12; `heavy pnpm run generate:api`
- [x] 7. Web: the page for both sides, its entries, the owner's tick; fr and en
- [x] 8. The mutations of the Test Plan, noted in Result
- [x] 9. Docs: architecture, business rules, register, privacy sentence, runbook

## Validation

- [x] Commands green via `heavy` (one verify at close)
- [x] Browser, 390 and 1440, fr and en, through `binah-heavy binah-serve` and `cdt`: every level, no history, a fault of each kind, the tick
- [x] `RELIABILITY_SINCE` set to the merge day; the migration renamed after the last merged one

## Acceptance Traceability

- AC 1: `apps/api/test/reliability.e2e-spec.ts::AC 1: five orders handed over at five shops…`; `apps/api/test/reliability.e2e-spec.ts::AC 1: an order counts 24 h and 10 minutes after the handover…`; `apps/web/__tests__/reliability.test.tsx::very reliable: the level, its sentence…`
- AC 2: `apps/api/src/reputation/reliability/reliability-rules.spec.ts::has one table for both parties…`; `apps/api/test/reliability.e2e-spec.ts::AC 2: a dispute decided against weighs the same…`
- AC 3: `apps/api/src/reputation/reliability/reliability-rules.spec.ts::is new and neutral under 3…`; `apps/api/src/reputation/reliability/reliability-rules.spec.ts::gives the same answer as the fractions of the spec`; `apps/api/test/reliability.e2e-spec.ts::AC 3: a shop with no order is « new »…`
- AC 4: `apps/api/src/reputation/reliability/handover-rule.spec.ts::counts nothing for a self-dealt order…`; `apps/api/test/reliability.e2e-spec.ts::AC 4 (4 in 30 days; days 0, 20, 40; settled out of order; owner, recipient number, verified number; under 1 000 F)`
- AC 5: `apps/api/test/reliability.e2e-spec.ts::AC 5: a fault 12 months and 1 day old, or voided…`; `apps/api/test/reliability.e2e-spec.ts::AC 5: past 50 live faults…`
- AC 6: `apps/api/test/reliability.e2e-spec.ts::AC 6: each party reads its own facts only…`; `apps/api/src/roles-coverage.spec.ts`
- AC 7: `apps/api/src/reputation/reliability/handover-rule.spec.ts::takes the point from the side a dispute was decided against…`; `apps/api/test/reliability.e2e-spec.ts::AC 7 (open then decided with part refunded; whole refund, against the reader, bad faith; settled by the parties)`
- AC 8: `apps/api/src/reputation/reliability/deadline-rule.spec.ts`; `apps/api/test/reliability.e2e-spec.ts::AC 8 (09:00, 10:00, 11:00, never; the 10 minute margin; suspended meanwhile or before)`
- AC 9: `apps/api/test/reliability.e2e-spec.ts::AC 9 (misleading and photos, restored; piracy, catalogue, dismissed; restored then removed again)`
- AC 10: `apps/api/test/reliability.e2e-spec.ts::AC 10 (twice; two instances; three passes; one order failing then counted at the next run)`
- AC 11: `apps/api/test/reliability.e2e-spec.ts::AC 11: nothing before RELIABILITY_SINCE counts…`
- AC 12: `apps/api/test/reliability.e2e-spec.ts::AC 12 (deleted before the job, after it, while it writes)`
- AC 13: `apps/web/__tests__/reliability.test.tsx (each level, fr and en; no history; error; the shop page)`; `apps/web/__tests__/account.test.tsx::« Ma fiabilité » opens /account/reliability…`; `apps/web/__tests__/admin-disputes.test.tsx::story 18-01: the false-statement tick…`; browser, see Result

## Human to-do

- [ ] (before: later) When the site opens, raise `TERMS_VERSION` and `TERMS_DATE` once, so that accounts accept the privacy page with its new sentences (owner's decision of 01/01/2027).
- [ ] (before: later) Drop the story's throwaway databases: every database starting `binah_s1801`.

## Result

Built as planned; what differs is in `plan.md` « Taken while implementing ».

### Tests (single files; no full suite nor verify)

- `test/reliability.e2e-spec.ts`: 29/29 on `binah_s1801_test`. `test/disputes-admin.e2e-spec.ts` (bad faith): green in the same first run (42 tests, the only 2 failures in the new file, both test setup, fixed). `test/migrations/reliability.e2e-spec.ts`: 6/6.
- API unit (`reputation`, `disputes`, routes, register, cron locks): 93/93 in 11 files; modules touched before: 212/212 in 41 files.
- Web (`reliability`, `account`, `admin-disputes`, legal, messages, navigation): 153/153 in 10 files.
- Typecheck of `apps/api` and `apps/web`, `lint:deps`, the four `check-*` scripts: green. `prisma migrate diff`: no drift from this story.

### Mutations (each restored; each turned red)

| Mutation | Red |
|---|---|
| 24 h 10 margin at 24 h | e2e AC 1 |
| pair looked for before only (`lt: row.at`) | e2e AC 4 (a later order already judged) |
| `forShop` left true after a lost dispute | unit `handover-rule`, e2e AC 7 |
| `judgedAt` returns `acceptBy` | 3 unit, 3 e2e AC 8 |
| unique origin index dropped (scratch DB, recreated) | 4 e2e, AC 9 and 10 |

### Performance

10 000 facts for one shop among 100 000 rows (`EXPLAIN ANALYZE`, rolled back): count 1.9 ms on `ReliabilityFact_storeId_at_idx`; the faults read 0.4 ms on an empty table. Bound: 50 ms.

### Browser (390 and 1440, fr and en, `cdt`, scratch database)

- Reader: empty state, « Fiable », « Très fiable », « À surveiller »; shop: « À surveiller » with the four kinds of fault; the error state with « Réessayer »; the entries in the account and on « Ma vitrine »; the owner's tick and its confirmation. No horizontal overflow, italic, capitals or native control in `main` of the reliability pages.
- The server uses the real `RELIABILITY_SINCE` (2027-01-02 00:00 Douala): the seeded facts and faults were dated just after it in the scratch database, so every date shown is 2 January.
- The error state was forced by renaming the scratch `ReliabilityFact` table, then renamed back.
- The document is 918 px taller than the footer's top on the reader's pages, as on `/fr/help` and `/fr/orders`: the shared shell.

### Not checked

- Full suite, full verify, review capture.
- « Nouveau » with some orders counted (only without history) in the browser; held by unit and component tests.
- A production build of the web; the cron firing by itself (tests call the job).
- `ai-flow harness preflight --story` (high risk, STRICT) and the reading of bethl's rules spec were done after implementation, not before.

### Open points

- `note` reads from the latest noted handover minus 1 h: right while `handedOverAt` is the server's now; a backfill of older handovers would be skipped.
- A deadline is looked for in orders paid in the last 9 days: a job down longer forgets it, in the shop's favour.
- 08-20 will add ends of a paid order: `missedDeadlines` reads the paid statuses only, so it must decide what an order cancelled unaccepted counts.

### Review round 1 (findings in `plan.md` « Review findings »)

Tests on the tree with develop merged (08-07), single files, on `binah_s1801f1_test`; no full suite nor verify.

- API e2e: `reliability` 30/30 and its migration 6/6; `refunds` 31/31; `disputes-admin` 13/13. The four files in one run on a loaded machine had 15 failures (20 s timeouts and what followed them) in `refunds` and `reliability`; each passed run by itself.
- API unit (`reputation`, `disputes`, `orders`, `moderation`, `listings`, `common`, routes, register): 929/932 in 76 files; the 3 are 5 s timeouts of `env.spec.ts` under load, 21/21 alone.
- Web, 20 files touched or neighbouring: 331/331. `typecheck`, `lint` (with the `check-*` scripts), `lint:deps`: green.
- Browser (`cdt`, production build, 390 and 1440, fr and en): the reader's and the shop's pages with the new texts, the suspended shop's line, the admin's « réservé » state, a decided dispute with and without the tick. The suspended line's left alignment was changed after the screenshots and checked by removing the class in the page, not rebuilt.
- Not checked: the decision's confirmation in the browser (component test only), full verify, review capture.

### Rollback Notes

Revert the merge, then, once the reverted code is up, run `apps/api/prisma/rollbacks/20270102010000_reliability.down.sql`. Nothing else reads the two tables. Lost: the facts and faults, and the owner's « bad faith » ticks (the journal keeps them). To stop the job alone: remove its `@Cron` line.

### Close (02/01/2027)

- Review round 2 (Opus, whole diff): FAIL, one P2 and four P3. The P2 and three P3 are fixed, P3-2 is set aside (plan.md « Review findings »). The fixes of round 2 are held by their tests; no reviewer read them again.
- `RELIABILITY_SINCE` is 02/01/2027 00:00 Douala. The migration `20270102010000_reliability` sorts after every migration of develop (3f3a0e88, contained) and after the one of 08-09 (`20270101115000`), not merged yet.
- Tests of the round 2 fixes, on `binah_s1801c_test`: `reliability` e2e 31/31, and 30/31 with the later facts of a pair not looked at (`lt: row.at`); API unit `reputation` and roles 60/60; web, 4 files, 89/89; typecheck, oxlint of api and web, the `check-*` scripts: green.
- `ai-flow verify` on ab69acf7, fresh database `binah_s1801cv_test`: typecheck, test, lint, `lint:deps` green, no scan finding; its warning: the criteria then unticked. Web 150 files, 2538 tests. The log keeps no count of the API tests (their task is never cached); the command passes only when unit, e2e and both speed files pass.
- Browser (`cdt`, production build, 390 and 1440, fr and en): a reader with no history, a reader « Très fiable » with the new texts, the admin's state without its label. The shop's page with facts was not looked at again.
- Not run: the Playwright journeys (`test:e2e:web`), the cron firing by itself, this branch merged with 08-09.
