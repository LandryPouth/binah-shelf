#!/usr/bin/env bash
# Dump the database, encrypt it with age and upload it as <prefix>/<date>.dump.age (story 13-04).
# The plain dump only goes through pipes: it is never written to disk.
#
# Variables: BACKUP_DATABASE_URL (read-only role), BACKUP_AGE_RECIPIENT (public key), R2_ENDPOINT,
# R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY. Optional: BACKUP_PREFIX (default binah).
set -euo pipefail
# shellcheck source=scripts/backup/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

need_vars BACKUP_DATABASE_URL BACKUP_AGE_RECIPIENT "${R2_VARIABLES[@]}"
need_tools pg_dump pg_restore psql age aws

umask 077
work=$(mktemp -d)
trap 'find "$work" -delete' EXIT

# A dump of the wrong (or an empty) database succeeds: refuse it before it looks like a backup.
users=$(sql "$BACKUP_DATABASE_URL" 'SELECT count(*) FROM "User"') || fail "cannot read the database to back up"
[ "$users" -gt 0 ] || fail "the database holds no user: not the database to back up"
tables=$(count_tables "$BACKUP_DATABASE_URL") || fail "cannot count the tables"

# pg_restore reads the archive's table of contents from a copy of the stream, as it goes to age.
mkfifo "$work/copy"
pg_restore --list < "$work/copy" > "$work/contents" 2> "$work/list.err" &
lister=$!
encrypted="$work/backup.dump.age"
if ! pg_dump --format=custom --no-owner --no-privileges "$BACKUP_DATABASE_URL" 2> "$work/dump.err" |
  tee -p "$work/copy" | age -r "$BACKUP_AGE_RECIPIENT" -o "$encrypted" 2> "$work/age.err"; then
  show_errors "$work/dump.err"
  show_errors "$work/age.err"
  fail "pg_dump or age failed: nothing uploaded"
fi
if ! wait "$lister"; then
  show_errors "$work/list.err"
  fail "the dump is empty or unreadable: nothing uploaded"
fi
for table in User Order Listing _prisma_migrations; do
  grep -qE "TABLE DATA public \"?${table}\"? " "$work/contents" ||
    fail "the dump holds no data for table ${table}: nothing uploaded"
done

key="${BACKUP_PREFIX:-binah}/$(date -u +%F).dump.age"
size=$(wc -c < "$encrypted")
s3 s3 cp "$encrypted" "s3://${R2_BUCKET}/${key}" --metadata "tables=${tables}" --only-show-errors ||
  fail "upload failed"
stored=$(s3 s3api head-object --bucket "$R2_BUCKET" --key "$key" --query ContentLength --output text) ||
  fail "the uploaded object cannot be read back"
[ "$stored" = "$size" ] || fail "the stored object has ${stored} bytes, ${size} were sent"

echo "backup: uploaded ${key} (${size} bytes, ${tables} tables)"
