#!/usr/bin/env bash
# Restore a backup into an EMPTY database and check that it opens (story 13-04). Also the way to
# restore by hand: docs/ops/backups.md.
#
# Variables: RESTORE_DATABASE_URL (an empty database), BACKUP_AGE_IDENTITY (the private key), and
# either R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY (the latest nightly
# object, or BACKUP_OBJECT_KEY), or BACKUP_FILE with EXPECTED_TABLES (a file already downloaded).
# Optional: BACKUP_PREFIX (binah), BACKUP_MAX_AGE_DAYS (2, latest object only),
# MIGRATIONS_DIR (this repository's).
set -euo pipefail
# shellcheck source=scripts/backup/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

need_vars RESTORE_DATABASE_URL BACKUP_AGE_IDENTITY
need_tools pg_restore psql age

umask 077
work=$(mktemp -d)
trap 'find "$work" -delete' EXIT

migrations=${MIGRATIONS_DIR:-"$(dirname "${BASH_SOURCE[0]}")/../../apps/api/prisma/migrations"}
last=$(find "$migrations" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | LC_ALL=C sort | tail -n 1)
[ -n "$last" ] || fail "no migration found in the repository"

# Never restore over data: a manual restore goes to a new database too.
present=$(count_tables "$RESTORE_DATABASE_URL") || fail "cannot reach the database to restore into"
[ "$present" = 0 ] || fail "the target database is not empty (${present} tables): nothing restored"

if [ -n "${BACKUP_FILE:-}" ]; then
  need_vars EXPECTED_TABLES
  file=$BACKUP_FILE
  expected=$EXPECTED_TABLES
else
  need_vars "${R2_VARIABLES[@]}"
  need_tools aws
  prefix=${BACKUP_PREFIX:-binah}
  key=${BACKUP_OBJECT_KEY:-}
  if [ -z "$key" ]; then
    listed=$(s3 s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "${prefix}/" \
      --query 'Contents[].Key' --output text) || fail "cannot list the bucket"
    key=$(tr '\t' '\n' <<< "$listed" |
      { grep -E "^${prefix}/[0-9]{4}-[0-9]{2}-[0-9]{2}\.dump\.age$" || true; } | LC_ALL=C sort | tail -n 1)
    [ -n "$key" ] || fail "no backup in the bucket"
    day=${key#"${prefix}/"}
    oldest=$(date -u -d "${BACKUP_MAX_AGE_DAYS:-2} days ago" +%F)
    [[ ! "${day%.dump.age}" < "$oldest" ]] || fail "the latest backup (${key}) is too old: the nightly job stopped"
  fi
  file="$work/backup.dump.age"
  s3 s3 cp "s3://${R2_BUCKET}/${key}" "$file" --only-show-errors || fail "download of ${key} failed"
  expected=$(s3 s3api head-object --bucket "$R2_BUCKET" --key "$key" --query Metadata.tables --output text) ||
    fail "cannot read the object's metadata"
  echo "backup: restoring ${key}"
fi
[ -s "$file" ] || fail "the backup file is empty"

printf '%s\n' "$BACKUP_AGE_IDENTITY" > "$work/identity"
# Decrypted in the pipe only, restored in one transaction: a damaged file leaves nothing behind.
if ! age -d -i "$work/identity" "$file" 2> "$work/age.err" |
  pg_restore --no-owner --no-privileges --exit-on-error --single-transaction \
    -d "$RESTORE_DATABASE_URL" 2> "$work/restore.err"; then
  show_errors "$work/age.err"
  show_errors "$work/restore.err"
  fail "decryption or restore failed"
fi

tables=$(count_tables "$RESTORE_DATABASE_URL") || fail "cannot count the restored tables"
[ "$tables" = "$expected" ] || fail "${tables} tables restored, ${expected} when the dump was taken"
applied=$(sql "$RESTORE_DATABASE_URL" 'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name COLLATE "C" DESC LIMIT 1') ||
  fail "cannot read the migrations table"
[ "$applied" = "$last" ] || fail "last migration restored is '${applied}', the repository's is '${last}'"
for table in User Order Listing; do
  rows=$(sql "$RESTORE_DATABASE_URL" "SELECT count(*) FROM \"${table}\"") || fail "cannot read table ${table}"
  [ "$rows" -gt 0 ] || fail "table ${table} is empty"
  echo "backup: ${table} has rows"
done
echo "backup: restore checked: ${tables} tables, last migration ${applied}"
