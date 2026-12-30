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
- [ ] Given `docs/ops/backups.md`, When followed on the preview, Then a manual restore to a new database works (run's proof in `## Result`).

## Commands

```
pnpm run lint
shellcheck scripts/backup/*.sh
```

## Human to-do

- [ ] (before: deploy) Create the storage bucket (R2 or per Decisions), a token limited to it, the 30-day lifecycle; generate the `age` key pair (private key in the password manager, offline copy); set GitHub secrets `BACKUP_DATABASE_URL`, `BACKUP_AGE_RECIPIENT`, `BACKUP_AGE_IDENTITY`, `R2_*` for production.
- [ ] (before: deploy) Run `backup-role.sql` on the production database (production action, explicit go) and store the role's password in the password manager.
- [ ] (before: deploy) Preview first: bucket, lifecycle, `age` key, `backup-role.sql` on the preview database, the secrets of `docs/ops/backups.md` with preview values, variable `PG_MAJOR` if the database is not 17; then dispatch both workflows, try the corrupted object and one restore by hand (criteria 1, 2, 3, 5).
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

## Review findings

### Round 1 — FAIL (two independent reviewers) — 1 P1, 4 P2, 12 P3

- [ ] P1 .github/workflows/backup-restore-test.yml:36-45 — GitHub prints the service container's log when the job stops, and PostgreSQL logs `DETAIL`, `CONTEXT` and `STATEMENT` on any error: a failed restore of production puts emails, phones and hashes in a public log (seen with test data on CI run 50353528129) — fix: the server logs nothing of the data before the restore starts (`log_min_messages` and `log_min_error_statement` at `panic`, or a container whose log is never printed); a test that fails without it, proven on a local PostgreSQL container with a failing row.
- [ ] P2 story.md:21 — a botched replacement lost the end of criterion 5, the `## Commands` and `## Human to-do` headings and two owner to-dos — fix: restore them from e5133164, put the three new to-dos under the heading.
- [ ] P2 docs/ops/backups.md step 4, apps/api/prisma/sql/backup-role.sql:5 — `\password` sends a hashed password, which Neon is reported to refuse (one third-party report) — fix: a documented `ALTER ROLE` in plain text that keeps the password out of the command line and history; to-do: tried on the preview first.
- [ ] P2 docs/ops/backups.md « Restaurer à la main » — a lost Neon project is not covered: no new project step, the recreated role has no password, `PRODUCTION_DB_HOST` keeps guarding the dead host — fix: the three added.
- [ ] P2 scripts/backup/dump.sh:39 — a manual run after an accident overwrites the good copy of the same day — fix: never overwrite; a second run the same day gets the time in its name; restore-check reads both forms; test with two runs.
- [ ] P3 one read-write token serves both workflows and can delete every backup — fix: a read-only token for the restore test, an R2 bucket lock, both in the runbook and the to-do.
- [ ] P3 the age private key is a repository secret any pushed branch can read — fix: a GitHub `environment` limited to the deployed branches, declared in both workflows; to-do line.
- [ ] P3 backup-role.sql:12-17 — an existing role with admin attributes or memberships is accepted — fix: raise an exception.
- [ ] P3 restore-check.sh:67 — a migration merged after the dump fails a good backup — fix: the last migration recorded with the dump, or a known older one accepted and its lag reported.
- [ ] P3 restore-check.sh:44 — « too old » blocks an emergency restore and says no way out — fix: name `BACKUP_OBJECT_KEY` in the message and the runbook.
- [ ] P3 a disabled schedule is silent while the 30-day rule empties the bucket — fix: said in the runbook with its consequence; a heartbeat monitor as a to-do, with 13-05.
- [ ] P3 the schedules run before anything is configured: a failure and a public issue every night — fix: the scheduled runs wait for a repository variable `BACKUP_ENABLED`, saying so in the job summary; dispatch stays open; to-do line.
- [ ] P3 scripts/backup/lib.sh `s3()` — the AWS CLI's errors reach the public log unfiltered — fix: through `show_errors`.
- [ ] P3 backup-restore-test.yml:32 — a mutable image tag receives the decrypted database — fix: pinned by digest.
- [ ] P3 scripts/backup/report-failure.sh:11 — an outsider's issue with the same title swallows the alerts — fix: only issues opened by the workflow's own account.
- [ ] P3 lib.sh:45, dump.sh:36 — connection URLs with the password are command arguments — fix: through the environment.
- [ ] P3 docs — `PG_MAJOR` must be the database's own major version; the R2 token must also be kept in the password manager; the role's limits (temporary tables) said in the SQL comment; 30 days of backups to be said in 13-03's privacy text (a line in that story).
