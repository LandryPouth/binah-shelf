# Tasks — Story 14-04

## Status: in-progress

## Pre-Implementation

- [x] Read this story's `spec.md`, `plan.md`, the epic index (Porting rules) and the bethl sources

## Implementation

- [x] Port `cron-lock` and its spec (red), own two-key class
- [x] Wrap every `@Cron` job; coverage spec

## Validation

- [ ] Commands of `plan.md` green, via `flock … heavy`

## Human to-do

## Result

`withCronLock` (`apps/api/src/common/cron-lock.ts`) ported from bethl: a transaction takes `pg_try_advisory_xact_lock(801, <job key>)`, runs the job or returns `skipped` (debug log), bounded by Prisma's transaction timeout plus a local `idle_in_transaction_session_timeout`. The four `@Cron` jobs (hold sweep 50 s, session, photo and phone-code cleanups 10 min) go through it; a coverage spec fails on any `@Cron` method that does not. Proved on `binah_test` with two clients: two sweeps started together run the body once, a stuck run frees the lock at its timeout. No migration.

### Rollback Notes
