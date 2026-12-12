# Story 14-04 — Chaque tâche planifiée tourne une seule fois

## User Value

When two API instances run at once (a Render deploy overlaps the old and the new one, or a later scale-out), each scheduled job — releasing expired holds every minute, cleaning sessions, photos and phone codes — runs once per scheduled run, not twice, as long as the instances fire it within its minimum hold (seconds apart). The owner gets no duplicated work, no doubled logs, and no race between two sweeps.

**Must land first:** nothing.

## Requirements

- Ported from bethl `apps/api/src/common/cron-lock.ts` (+ `cron-lock.spec.ts`) into `apps/api/src/common/cron-lock.ts`:
  - `withCronLock(prisma, key, job, { timeoutMs })` runs `job` inside a transaction that first takes `pg_try_advisory_xact_lock(<class>, <key>)`; if another instance holds it, the run is skipped and logged at debug level;
  - a `CRON_LOCK` table of stable keys, one per job, in **its own two-key class** (`CRON_LOCK_CLASS`), so it can never collide with binah's other advisory locks (`cart-lock.ts`, `shelf.service.ts` two-key classes; `hashtext(...)` one-key locks of phone verification and the WhatsApp webhook);
  - a statement timeout so a stuck job frees the lock.
- Wrapped jobs: `inventory/stock-hold-sweep.service.ts`, `identity/session-cleanup.service.ts`, `listings/photo-cleanup.service.ts`, `phone-verification/phone-verification-cleanup.service.ts`, and every `@Cron` added since (07-05's order expiry sweep, 07-06 if any).
- A spec fails if a `@Cron` method in `apps/api/src` does not go through `withCronLock` (pattern of `inventory-writes.spec.ts`).
- If story 14-01 has landed, an error thrown in a job is reported through the `ErrorReporter`.

## Acceptance Criteria

- [x] Given two concurrent calls of the hold sweep against the test database, when both start together, then the sweep body runs once and the other call returns skipped.
- [x] Given the lock held by a crashed transaction, when it times out, then the next run takes the lock.
- [x] Given the `CRON_LOCK_CLASS`, when compared with every other advisory-lock class in `apps/api/src`, then it is distinct (spec).
- [x] Given a new `@Cron` method without `withCronLock`, when the spec runs, then it fails naming the file.

## Edge Cases

- A job that needs its own long transaction (photo cleanup calls Cloudinary): the lock transaction only guards the start; the job releases it before network calls if bethl's pattern allows, otherwise the timeout covers the longest run — Decision.

## UX

None.

## Out of Scope

A job scheduler service; job dashboards.
