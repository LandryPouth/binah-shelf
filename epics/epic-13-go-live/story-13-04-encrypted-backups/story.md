# Story 13-04 — Sauvegardes chiffrées et restauration prouvée

## Status: in-progress

Mode: **STANDARD** (a scheduled workflow, a script, a runbook; no app code). Scout: no. Starts once **13-01** has landed.

Every night a GitHub Actions workflow dumps the production database (`pg_dump --format=custom`, through a read-only backup role), encrypts it with `age` to a public recipient key, and uploads it to object storage (Cloudflare R2 per the decision below) under `binah/<date>.dump.age`; the bucket's lifecycle deletes files after 30 days. Once a month a second workflow downloads the latest dump, decrypts it with the identity held in GitHub secrets, restores it into a throwaway PostgreSQL service container, and checks it opens: the migrations table matches the repo's last migration, and row counts of `User`, `Order`, `Listing` are non-zero. A failure of either workflow opens an issue (and Sentry, if 13-05 has landed). No dump ever touches the repo, a log, or an artifact kept by GitHub. `docs/ops/backups.md` (fr): where backups are, how to restore by hand (to a new database, then switch `DATABASE_URL`), what a 30-day retention means for the privacy policy (13-03), and the provider's own point-in-time history if the plan has one.

Files: `.github/workflows/backup.yml`, `.github/workflows/backup-restore-test.yml`, `scripts/backup/{dump,restore-check}.sh` (+ a shellcheck job), `apps/api/prisma/sql/backup-role.sql` (the read-only role, run by the owner), `docs/ops/backups.md`.
Anchors: 14-07's nightly workflow (schedule and secrets pattern), `.github/workflows/ci.yml` (pinned actions, 13-02).
Avoid: running anything against production from the run; storing a decrypted dump anywhere but the restore job's container.

The run proves the workflows against the **preview** database (same secrets names, preview values) before the owner points them at production.

## Acceptance Criteria

- [ ] Given the preview database and preview secrets, When `backup.yml` runs (dispatch), Then one encrypted object lands in the preview bucket, and the job log shows no connection string, no data and no key.
- [ ] Given that object, When `backup-restore-test.yml` runs, Then it restores into a service container and the checks pass; Given a corrupted object, Then the job fails and opens an issue.
- [ ] Given the bucket, When inspected, Then a 30-day lifecycle rule exists (documented command in the runbook).
- [x] Given `backup-role.sql`, When reviewed, Then the role can only `SELECT` (and `USAGE` on schemas), never write.
- [ ] Given `docs/ops/backups.md`, When followed on the preview, Then a manual restore to a new database works (run's proof in `- [ ] (before: deploy) Preview first: bucket, lifecycle, `age` key, `backup-role.sql` on the preview database, the secrets of `docs/ops/backups.md` with preview values, variable `PG_MAJOR` if the database is not 17; then dispatch both workflows, try the corrupted object and one restore by hand (criteria 1, 2, 3, 5).
- [ ] (before: deploy) Set the repository variable `BACKUP_DEPLOYED_REF=main` when the secrets move to production.
- [ ] (before: deploy) Once this is merged into `develop`, the nightly run fails and opens « Nightly backup failed » until the secrets exist: set them, or disable the two workflows in Actions until then (and re-enable them).

## Result

- Files: `scripts/backup/{dump,restore-check,report-failure,lib}.sh` (+ `.shellcheckrc`), `.github/workflows/backup.yml`, `.github/workflows/backup-restore-test.yml`, CI job `shellcheck`, `apps/api/prisma/sql/backup-role.sql`, `scripts/backup.test.mjs`, `docs/ops/backups.md`, one line of `docs/deployment.md`.
- Local round trip (30/12, outside verify), through `binah-heavy`, local PostgreSQL 16, `age` 1.1.1 unpacked from Ubuntu's package, a throwaway key, the storage being a local stand-in for the `aws` CLI:
  - source `binah_1304_src_023613` (migrated, `db:seed`, part of `seed:demo`), role created from `backup-role.sql`; `DELETE`, `UPDATE`, `INSERT`, `TRUNCATE`, `CREATE TABLE`, `DROP TABLE` all refused; a table created afterwards is readable;
  - dump with that role: 360 445 bytes, `age` header, unreadable without the key; restored into `binah_1304_dst_023613`: 58 tables, `User` 12/12, `Order` 15/15, `Listing` 445/445, `Book` 233/233, last migration `20261218200100_dispute_decided_kinds`; a second restore from the file (`BACKUP_FILE`) into `binah_1304_manual_023613` passed;
  - refused, exit 1: wrong key, one flipped byte, truncated file, empty file (target left with 0 tables), non-empty target, table count 999, latest backup of 2020, upload error, bad recipient, wrong password, missing database, database without users;
  - no connection string, password or key in the output of the good dump and restore.
- Left on the local server (nothing dropped): databases `binah_1304_src_023613`, `binah_1304_dst_023613`, `binah_1304_dst2_023613`, `binah_1304_manual_023613`, `binah_1304_stale_023613`. The proof role was dropped. The dev database `binah` was not used.
- Checks: `node --test scripts/backup.test.mjs` 19/19; `node --test "scripts/*.test.mjs"` 140/140; `shellcheck scripts/backup/*.sh` (0.11.0) clean; `heavy pnpm run lint` exit 0. No package's TypeScript touched: no typecheck.
- Not proven: nothing ran on GitHub Actions (workflows, service container, PGDG install, issue creation) nor against R2 or any preview; PostgreSQL 17 (the workflows' default) was not run; the lifecycle command comes from Cloudflare's documentation.
- Found, not fixed (outside the story): `pnpm --filter @binah/api seed:demo` stops at `bookRequest.create()` on `budgetXaf`, a field the schema no longer has.

### Rollback Notes

- Disable the workflows; nothing in the app depends on them.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | Preview dispatch: one encrypted object, clean log | Not proven: no preview secrets nor bucket. Local round trip in Result (outside verify); `scripts/backup.test.mjs::a good dump is uploaded encrypted under the date` |
| 2 | Restore workflow passes; a corrupted object fails and opens an issue | Not proven on GitHub. `scripts/backup.test.mjs::restore: fails on a corrupted or empty object, an empty bucket and a stale backup`, `::a failed run opens one issue, then comments on it`; local corrupted restore (outside verify) |
| 3 | 30-day lifecycle rule on the bucket | Not proven: no bucket. Command in `docs/ops/backups.md` |
| 4 | The role only reads | `scripts/backup.test.mjs::the backup role is granted reading only`; refusals on a real database (outside verify, Result) |
| 5 | Manual restore on the preview following the runbook | Not proven on the preview. Local restore into a new database (outside verify, Result) |
