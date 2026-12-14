# Plan — Story 18-01

## Implementation Context

Likely files:
- migration `ReliabilityFault`, `ReliabilityFact` (handed-over facts, unique per pair and 30-day bucket) (+ `.down.sql`);
- `packages/shared/src/reliability-rules.ts` (+ spec, cases copied from bethl's `reliability-rules.spec`), `apps/api/src/reputation/{reputation.module,facts-collector.service,reliability.service,reliability.controller}.ts` (+ specs), `reputation/public`;
- `orders/public`, `disputes/public`, `moderation/public` (read); `.dependency-cruiser.cjs` (`reputation-boundaries`);
- web « Ma fiabilité » (reader account, seller space), fr/en; `apps/api/test/reliability.e2e-spec.ts`.

Search anchors: bethl `apps/api/src/reviews/reliability-rules.ts` (read-only reference), `decidedAgainst`, `HANDED_OVER`, `AUDIT_KINDS`.

Execution mode: `STRICT`. Scout pre-step: yes (every event source: orders, disputes, moderation, payments refunds).

Avoid: any effect on search, trust or sanctions (later stories); writing other modules' tables.

Validation focus:
- one scale for both parties (a spec asserts the table is symmetric);
- anti-gaming counts.

## Decisions

- Reuse bethl's smoothed rate and levels (shipped and tested in bethl 40-03), extended to both sides with one table (owner principle 4).
- « Nouveau » is neutral, never a penalty (owner principle 3).

## Security Questions (for the STRICT review)

- Can anyone read another person's faults?
- Can a party create facts for itself (self-orders, shared numbers)?

## Test Plan

Unit: rules table (symmetry, smoothing, expiry, pair bucket). e2e: collection from events, pages, privacy. Browser 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; new tables, no effect elsewhere.
