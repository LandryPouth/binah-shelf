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
- [ ] Given `backup-role.sql`, When reviewed, Then the role can only `SELECT` (and `USAGE` on schemas), never write.
- [ ] Given `docs/ops/backups.md`, When followed on the preview, Then a manual restore to a new database works (run's proof in `## Result`).

## Commands

```
pnpm run lint
shellcheck scripts/backup/*.sh
```

## Human to-do

- [ ] (before: deploy) Create the storage bucket (R2 or per Decisions), a token limited to it, the 30-day lifecycle; generate the `age` key pair (private key in the password manager, offline copy); set GitHub secrets `BACKUP_DATABASE_URL`, `BACKUP_AGE_RECIPIENT`, `BACKUP_AGE_IDENTITY`, `R2_*` for production.
- [ ] (before: deploy) Run `backup-role.sql` on the production database (production action, explicit go) and store the role's password in the password manager.

## Result

### Rollback Notes

- Disable the workflows; nothing in the app depends on them.
