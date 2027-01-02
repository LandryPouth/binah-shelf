# Story 13-04 — Sauvegardes chiffrées et restauration prouvée

## Status: done

Mode: **STANDARD** (a scheduled workflow, a script, a runbook; no app code). Scout: no. Starts once **13-01** has landed.

Every night a GitHub Actions workflow dumps the production database (`pg_dump --format=custom`, through a read-only backup role), encrypts it with `age` to a public recipient key, and uploads it to object storage (Cloudflare R2 per the decision below) under `binah/<date>.dump.age`; the bucket's lifecycle deletes files after 30 days. Once a month a second workflow downloads the latest dump, decrypts it with the identity held in GitHub secrets, restores it into a throwaway PostgreSQL service container, and checks it opens: the migrations table matches the repo's last migration, and row counts of `User`, `Order`, `Listing` are non-zero. A failure of either workflow opens an issue (and Sentry, if 13-05 has landed). No dump ever touches the repo, a log, or an artifact kept by GitHub. `docs/ops/backups.md` (fr): where backups are, how to restore by hand (to a new database, then switch `DATABASE_URL`), what a 30-day retention means for the privacy policy (13-03), and the provider's own point-in-time history if the plan has one.

Files: `.github/workflows/backup.yml`, `.github/workflows/backup-restore-test.yml`, `scripts/backup/{dump,restore-check}.sh` (+ a shellcheck job), `apps/api/prisma/sql/backup-role.sql` (the read-only role, run by the owner), `docs/ops/backups.md`.
Anchors: 14-07's nightly workflow (schedule and secrets pattern), `.github/workflows/ci.yml` (pinned actions, 13-02).
Avoid: running anything against production from the run; storing a decrypted dump anywhere but the restore job's container.

The run proves the workflows against the **preview** database (same secrets names, preview values) before the owner points them at production.

## Acceptance Criteria

- [x] Given the preview database and preview secrets, When `backup.yml` runs (dispatch), Then one encrypted object lands in the preview bucket, and the job log shows no connection string, no data and no key. — Proven on the preview, 01/01/2027: [run 53191195862](https://github.com/LandryPouth/binah-shelf/actions/runs/53191195862) green, « uploaded binah/2027-01-01.dump.age (340827 bytes, 71 tables) »; its log holds no connection string, address, email or key (searched).
- [x] Given that object, When `backup-restore-test.yml` runs, Then it restores into a service container and the checks pass; Given a corrupted object, Then the job fails and opens an issue. — Proven 01/01/2027: [run 53191389296](https://github.com/LandryPouth/binah-shelf/actions/runs/53191389296) restored that backup and passed (71 tables); [run 53191542293](https://github.com/LandryPouth/binah-shelf/actions/runs/53191542293), on a truncated copy under `test/abime`, failed (« failed to decrypt ») and opened issue #194.
- [x] Given the bucket, When inspected, Then a 30-day lifecycle rule exists (documented command in the runbook). — Proven 01/01/2027 on the preview bucket, rules read back with the API: on `binah/`, deletion after 30 days and a lock of 29 days.
- [x] Given `backup-role.sql`, When reviewed, Then the role can only `SELECT` (and `USAGE` on schemas), never write.
- [x] Given `docs/ops/backups.md`, When followed on the preview, Then a manual restore to a new database works (run's proof in `## Result`). — Proven 01/01/2027: the preview's backup restored by hand (`BACKUP_FILE`) into a new, empty database, a **local** one (`## Result`); the switch of `DATABASE_URL` (step 5) was not played.

## Commands

```
pnpm run lint
shellcheck scripts/backup/*.sh
```

## Human to-do

- [ ] (before: deploy) Create the storage bucket (R2 or per Decisions), a token limited to it, the 30-day lifecycle; generate the `age` key pair (private key in the password manager, offline copy); set GitHub secrets `BACKUP_DATABASE_URL`, `BACKUP_AGE_RECIPIENT`, `BACKUP_AGE_IDENTITY`, `R2_*` for production.
- [ ] (before: deploy) Run `backup-role.sql` on the production database (production action, explicit go) and store the role's password in the password manager.
- [x] (before: deploy) Preview first: bucket, lifecycle, `age` key, `backup-role.sql` on the preview database, the secrets of `docs/ops/backups.md` with preview values, variable `PG_MAJOR` if the database is not 17; then dispatch both workflows, try the corrupted object and one restore by hand (criteria 1, 2, 3, 5). Done 01/01/2027 (`## Result`).
- [ ] (before: deploy) Set the repository variable `BACKUP_DEPLOYED_REF=main` when the secrets move to production.
- [ ] (before: deploy) GitHub environment `backup`, deployment branches limited to `develop` and `main`, created before the secrets: the backup secrets are its secrets, not the repository's. Then set the repository variable `BACKUP_ENABLED=true` (until then the scheduled runs do nothing). Preview: `BACKUP_ENABLED=true` set on 01/01/2027.
- [ ] (before: deploy) Two R2 tokens, both in the password manager: read and write for the nightly run, read only for the restore test (`R2_READ_ACCESS_KEY_ID`, `R2_READ_SECRET_ACCESS_KEY`); add the 29-day bucket lock of the runbook.
- [ ] (before: deploy) On the preview first, set the role's password with the runbook's `ALTER ROLE` and check that Neon accepts it.
- [ ] (before: deploy) Before the repository goes private: on a free plan GitHub stops the environment and its secrets; choose GitHub Pro or move the secrets to the repository, then run both workflows again (runbook, step 5).
- [ ] (before: deploy) The day after each setup, check that a scheduled run of *Backup* did the job, not only a manual one. Preview, set up on 01/01/2027: its first scheduled night run is still to be observed.
- [ ] (before: deploy) With 13-05: a heartbeat monitor that alerts when the nightly backup stops (a disabled schedule is silent).

## Result

- Files: `scripts/backup/{dump,restore-check,report-failure,lib}.sh` (+ `.shellcheckrc`), `.github/workflows/backup.yml`, `.github/workflows/backup-restore-test.yml`, CI job `shellcheck`, `apps/api/prisma/sql/backup-role.sql`, `scripts/backup.test.mjs`, `docs/ops/backups.md`, one line of `docs/deployment.md`.
- Local round trip (30/12, outside verify), through `binah-heavy`, local PostgreSQL 16, `age` 1.1.1 unpacked from Ubuntu's package, a throwaway key, the storage being a local stand-in for the `aws` CLI:
  - source `binah_1304_src_023613` (migrated, `db:seed`, part of `seed:demo`), role created from `backup-role.sql`; `DELETE`, `UPDATE`, `INSERT`, `TRUNCATE`, `CREATE TABLE`, `DROP TABLE` all refused; a table created afterwards is readable;
  - dump with that role: 360 445 bytes, `age` header, unreadable without the key; restored into `binah_1304_dst_023613`: 58 tables, `User` 12/12, `Order` 15/15, `Listing` 445/445, `Book` 233/233, last migration `20261218200100_dispute_decided_kinds`; a second restore from the file (`BACKUP_FILE`) into `binah_1304_manual_023613` passed;
  - refused, exit 1: wrong key, one flipped byte, truncated file, empty file (target left with 0 tables), non-empty target, table count 999, latest backup of 2020, upload error, bad recipient, wrong password, missing database, database without users;
  - no connection string, password or key in the output of the good dump and restore.
- Left on the local server (nothing dropped): databases `binah_1304_src_023613`, `binah_1304_dst_023613`, `binah_1304_dst2_023613`, `binah_1304_manual_023613`, `binah_1304_stale_023613`. The proof role was dropped. The dev database `binah` was not used.
- After review round 1 (30/12), outside verify, on a throwaway container of the pinned `postgres:17-alpine` (17.12), its `psql`, `pg_dump` and `pg_restore` run through `docker exec`:
  - a restore made to fail on a row holding a marker: the marker is in the server log (`DETAIL`, `CONTEXT`) with the script as reviewed, absent with `RESTORE_SILENCE_SERVER_LOG=1` (only the reload line);
  - `backup-role.sql` twice passes; refused after `CREATEDB` or a membership; the runbook's `ALTER ROLE` commands set a password holding a quote and a backslash, and the role signs in;
  - round trip through `binah-heavy`, throwaway key, local stand-in for `aws`: two runs the same day gave `2026-12-30.dump.age` (unchanged after the second) and `2026-12-30T055843Z.dump.age`, 361 352 bytes, 58 tables, migration recorded; each restored (the later one taken by default): `User` 12, `Order` 15, `Listing` 445, `Book` 233, equal to the source;
  - databases of that container, now stopped, not removed (`binah-1304-fix-pg`): `postgres`, `restore`, `restore_after`, `restore_before`, `rt_dst1`, `rt_dst2`, `rt_src`, `rt2_dst1`, `rt2_dst2`, `rt2_src`, `src`.
- After review round 2 (30/12), outside verify: `node --test scripts/backup.test.mjs` 37/37, `node --test "scripts/*.test.mjs"` 158/158, shellcheck clean, lint exit 0. On a throwaway `postgres:17-alpine` (`binah-1304-r2-pg`, removed on stop), after `prisma migrate deploy` with the runbook's `DATABASE_URL=…` form: `backup-role.sql` passes fresh and rerun, refuses an existing role with a table, column or sequence write right, a write through PUBLIC, schema `CREATE`, a default write privilege or an owned table; the runbook's `ALTER ROLE` with `PGPASSWORD` works and the role signs in. The gate step was run by the test, not by GitHub.
- Checks after round 1: `node --test scripts/backup.test.mjs` 32/32; `node --test "scripts/*.test.mjs"` 153/153; `shellcheck scripts/backup/*.sh` (0.11.0) clean; `heavy pnpm run lint` exit 0. No package's TypeScript touched: no typecheck.
- Not proven at closure (30/12; what the preview has proven since is below): nothing ran on GitHub Actions (workflows, service container, PGDG install, issue creation) nor against R2 or any preview; `pg_restore` 17 on a GitHub runner, the `backup` environment, the bucket lock, R2's `AccessDenied`-style labels and `ALTER ROLE` on Neon were not run; the lifecycle command comes from Cloudflare's documentation.
- Found, not fixed (outside the story): `pnpm --filter @binah/api seed:demo` stops at `bookRequest.create()` on `budgetXaf`, a field the schema no longer has.

### Preview, 01/01/2027 (done by the run, outside verify)

- *Backup*: the very first run refused a database without any user, on purpose, and opened issue #192; [run 53191195862](https://github.com/LandryPouth/binah-shelf/actions/runs/53191195862) then uploaded `binah/2027-01-01.dump.age` (340827 bytes, 71 tables).
- *Backup restore test*: [run 53191389296](https://github.com/LandryPouth/binah-shelf/actions/runs/53191389296) passed on that backup; [run 53191542293](https://github.com/LandryPouth/binah-shelf/actions/runs/53191542293), on a truncated copy under `test/abime`, failed (« failed to decrypt ») and opened issue #194. Object deleted, issues closed.
- By hand: the backup restored with `BACKUP_FILE` into a new empty local database: 71 tables, last migration `20270101100100_payout_notifications`, 11 users, 5 orders, 45 listings; a wrong `EXPECTED_TABLES` (70) was refused.
- Bucket rules read back with the API: lifecycle 30 days and lock 29 days on `binah/`.
- `BACKUP_ENABLED=true` set on 01/01/2027. **Open**: the first scheduled night run is still to be observed (Human to-do).
- What the setup taught is in `docs/ops/backups.md`.

### Rollback Notes

- Disable the workflows; nothing in the app depends on them.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | Preview dispatch: one encrypted object, clean log | Out of the suite, preview (01/01/2027): run 53191195862. In it: `scripts/backup.test.mjs::a good dump is uploaded encrypted under the date` |
| 2 | Restore workflow passes; a corrupted object fails and opens an issue | Preview (01/01/2027): runs 53191389296 (passes) and 53191542293 (truncated copy: fails, issue #194). `scripts/backup.test.mjs::restore: fails on a corrupted or empty object, an empty bucket and a stale backup`, `::a failed run opens one issue, then comments on it`, `::restore: the server log is silenced before any row reaches it` |
| 3 | 30-day lifecycle rule on the bucket | Preview bucket (01/01/2027): rules read back with the API. Command in `docs/ops/backups.md` |
| 4 | The role only reads | `scripts/backup.test.mjs::the backup role is granted reading only`; refusals on a real database (outside verify, Result) |
| 5 | Manual restore on the preview following the runbook | Preview backup restored by hand into a new local database (01/01/2027, `## Result`) |

## Review findings

### Round 1 — FAIL (two independent reviewers) — 1 P1, 4 P2, 12 P3

- [x] P1 .github/workflows/backup-restore-test.yml:36-45 — GitHub prints the service container's log when the job stops, and PostgreSQL logs `DETAIL`, `CONTEXT` and `STATEMENT` on any error: a failed restore of production puts emails, phones and hashes in a public log (seen with test data on CI run 50353528129) — fix: the server logs nothing of the data before the restore starts (`log_min_messages` and `log_min_error_statement` at `panic`, or a container whose log is never printed); a test that fails without it, proven on a local PostgreSQL container with a failing row.
  - Fixed: restore-check.sh closes the server log (`RESTORE_SILENCE_SERVER_LOG=1`, set by the workflow) and restores nothing if it cannot; tests `restore: the server log is silenced…` and `…cannot be silenced…` (2); proof in Result.
- [x] P2 story.md:21 — a botched replacement lost the end of criterion 5, the `## Commands` and `## Human to-do` headings and two owner to-dos — fix: restore them from e5133164, put the three new to-dos under the heading.
  - Fixed: sections restored from e5133164.
- [x] P2 docs/ops/backups.md step 4, apps/api/prisma/sql/backup-role.sql:5 — `\password` sends a hashed password, which Neon is reported to refuse (one third-party report) — fix: a documented `ALTER ROLE` in plain text that keeps the password out of the command line and history; to-do: tried on the preview first.
  - Fixed: `ALTER ROLE` fed on stdin, password read with no echo through `\getenv`; to-do added. Run on PostgreSQL 17, not on Neon.
- [x] P2 docs/ops/backups.md « Restaurer à la main » — a lost Neon project is not covered: no new project step, the recreated role has no password, `PRODUCTION_DB_HOST` keeps guarding the dead host — fix: the three added.
  - Fixed: new project step, password for the recreated role, `PRODUCTION_DB_HOST` to replace.
- [x] P2 scripts/backup/dump.sh:39 — a manual run after an accident overwrites the good copy of the same day — fix: never overwrite; a second run the same day gets the time in its name; restore-check reads both forms; test with two runs.
  - Fixed: the day taken, the next run is `<date>T<time>Z.dump.age`; test `dump: a second run the same day…`.
- [x] P3 one read-write token serves both workflows and can delete every backup — fix: a read-only token for the restore test, an R2 bucket lock, both in the runbook and the to-do.
  - Fixed: `R2_READ_*` secrets for the restore test, 29-day bucket lock in the runbook and to-do.
- [x] P3 the age private key is a repository secret any pushed branch can read — fix: a GitHub `environment` limited to the deployed branches, declared in both workflows; to-do line.
  - Fixed: `environment: backup` on both jobs; to-do added.
- [x] P3 backup-role.sql:12-17 — an existing role with admin attributes or memberships is accepted — fix: raise an exception.
  - Fixed: raises; tried on a real server.
- [x] P3 restore-check.sh:67 — a migration merged after the dump fails a good backup — fix: the last migration recorded with the dump, or a known older one accepted and its lag reported.
  - Fixed: the migration is recorded in the object's metadata and compared; the lag is reported. A file with no record accepts a migration the repository knows.
- [x] P3 restore-check.sh:44 — « too old » blocks an emergency restore and says no way out — fix: name `BACKUP_OBJECT_KEY` in the message and the runbook.
  - Fixed: the message and the runbook name `BACKUP_OBJECT_KEY`.
- [x] P3 a disabled schedule is silent while the 30-day rule empties the bucket — fix: said in the runbook with its consequence; a heartbeat monitor as a to-do, with 13-05.
  - Fixed: said in the runbook; to-do added.
- [x] P3 the schedules run before anything is configured: a failure and a public issue every night — fix: the scheduled runs wait for a repository variable `BACKUP_ENABLED`, saying so in the job summary; dispatch stays open; to-do line.
  - Fixed: `BACKUP_ENABLED`, with a job that writes why in the summary.
- [x] P3 scripts/backup/lib.sh `s3()` — the AWS CLI's errors reach the public log unfiltered — fix: through `show_errors`.
  - Fixed: filtered, known AWS causes named.
- [x] P3 backup-restore-test.yml:32 — a mutable image tag receives the decrypted database — fix: pinned by digest.
  - Fixed: `postgres:17-alpine` pinned by digest; `PG_MAJOR` no longer picks the server.
- [x] P3 scripts/backup/report-failure.sh:11 — an outsider's issue with the same title swallows the alerts — fix: only issues opened by the workflow's own account.
  - Fixed: `--app github-actions`.
- [x] P3 lib.sh:45, dump.sh:36 — connection URLs with the password are command arguments — fix: through the environment.
  - Fixed: the password goes through `PGPASSWORD`.
- [x] P3 docs — `PG_MAJOR` must be the database's own major version; the R2 token must also be kept in the password manager; the role's limits (temporary tables) said in the SQL comment; 30 days of backups to be said in 13-03's privacy text (a line in that story).
  - Fixed: runbook, SQL comment and one line in 13-03's spec.md (its privacy retention already listed the 30 days).

### Round 2 — FAIL (independent reviewer, whole diff) — 0 P1, 4 P2, 8 P3

- [x] P2 scripts/backup/report-failure.sh:12 — `gh issue list --app github-actions` finds nothing (checked on three public repositories): a new issue every failing night — fix: `--json number,title,author`, filtered on the author `app/github-actions` and the title; the stub returns several authors and applies the filter.
  - Fixed: `--json number,title,author`, filtered on `app/github-actions` and the title; the stub returns several authors, projects the fields and applies the real filter with `jq`. Checked: GitHub reports that login for issues opened by `github-actions[bot]` (public repository).
- [x] P2 .github/workflows/backup.yml:20-30, backup-restore-test.yml:25-35, docs/ops/backups.md:97-114 — `BACKUP_ENABLED` set in the wrong place or with another value skips every night in green while the manual runs pass — fix: a visible warning on dispatch when it is not `true`; the gate fails when it is set to anything else; the runbook says « variable du dépôt, pas de l'environnement » and has the owner check the next day that a *scheduled* run did the job.
  - Fixed: a `gate` job runs on every event, warns when the variable is unset, fails (and opens the issue) on a value that is not `true`; runbook: repository variable, check of a scheduled run the next day.
- [x] P2 docs/ops/backups.md:66-67,89, scripts/backup/lib.sh `split_password` — a password with `/`, `@`, `?` or `%` breaks the connection string and stays in the arguments — fix: the runbook asks for a long password of letters and digits; the script stops with a fixed message on a URL it cannot split.
  - Fixed: the runbook asks for letters and digits; `split_password` refuses a URL it cannot split, before any tool runs.
- [x] P2 backup.yml:32, backup-restore-test.yml:37, docs/ops/backups.md:83 — environments and their secrets stop on a private repository of a free plan, and this one goes private after the epics — fix: a runbook paragraph and a `(before: deploy)` to-do (GitHub Pro, or the secrets moved to the repository, then both workflows run again).
  - Fixed: paragraph in the runbook and `(before: deploy)` to-do.
- [x] P3 lib.sh:54 — `printf '%b'` reads a raw backslash of the password — fix: doubled first; test.
  - Fixed: backslashes doubled before `%b`; test.
- [x] P3 apps/api/prisma/sql/backup-role.sql:19-24 — an existing role with write grants or tables of its own is accepted — fix: refused, or revoked before the `GRANT SELECT`.
  - Fixed: the file raises for owned objects or any write right (table, column, sequence, schema, database, PUBLIC, default privileges); each refused, fresh and rerun pass, on a throwaway PostgreSQL 17.
- [x] P3 docs/ops/backups.md:71,75,148 — the owner role's password goes in the arguments — fix: through the environment, or the limit said.
  - Fixed: URL without password in the runbook, `PGPASSWORD` typed with no echo.
- [x] P3 docs/ops/backups.md:70-77,130-137 — pasted as a block, `read` swallows the next line — fix: « dans bash, ligne par ligne ».
  - Fixed: « dans bash, ligne par ligne ».
- [x] P3 docs/ops/backups.md:42-43,162-163, story 13-03 spec.md — deletion can take a day more than 30 — fix: « environ 31 jours ».
  - Fixed: « environ 31 jours » in the runbook and 13-03's spec.md.
- [x] P3 docs/ops/backups.md:146 — `prisma migrate deploy` without its command nor its variable could migrate the old base — fix: the full command with the restored database's URL.
  - Fixed: full command with the restored database's URL (`DATABASE_URL=… pnpm --filter @binah/api exec prisma migrate deploy`), run on a throwaway server.
- [x] P3 scripts/backup.test.mjs:195-208,302-323 — gate, environment and role are only matched as text — fix: the gate's step is run by the test with several values.
  - Fixed: the test extracts the gate step of both workflows and runs it with several values.
- [x] P3 Round 1's « outsider's issue » is ticked with a fix that does not work — fix: corrected with the first line above.
  - Fixed: corrected by the first line above; Round 1's `--app` is gone.

