# Tasks — Story 18-01

## Status: planned

Mode **STRICT**. Nothing unmerged is needed.

## Pre-Implementation

- [ ] Read `18-01-spec.md` (replaces the repository's spec), the plan, ORDER.md, bethl's `reliability-rules.ts` and its spec
- [ ] `ai-flow harness preflight --story` (STRICT); check that cron key 23 and lock class 821 are still free

## Implementation

Tests first in each step.

- [ ] 1. Pure rules: `reliability-rules`, `handover-rule`, `deadline-rule`
- [ ] 2. Migration, down file, migration test; `reliability-writes.spec.ts`; the legal register
- [ ] 3. Bad faith: column, DTO, `decisionOf`, journal, API tests
- [ ] 4. The read functions of `orders`, `disputes`, `moderation`, `listings` (`storeId`), and the boundaries
- [ ] 5. The job, step by step: AC 4, 7, 2, 8, 9, 10, 11
- [ ] 6. The two routes: AC 1, 3, 5, 6; the deletion hook: AC 12; `heavy pnpm run generate:api`
- [ ] 7. Web: the page for both sides, its entries, the owner's tick; fr and en
- [ ] 8. The mutations of the Test Plan, noted in Result
- [ ] 9. Docs: architecture, business rules, register, privacy sentence, runbook

## Validation

- [ ] Commands green via `heavy` (one verify at close)
- [ ] Browser, 390 and 1440, fr and en, through `binah-heavy binah-serve` and `cdt`: every level, no history, a fault of each kind, the tick
- [ ] `RELIABILITY_SINCE` set to the merge day; the migration renamed after the last merged one

## Human to-do

(none)

## Result

### Rollback Notes
