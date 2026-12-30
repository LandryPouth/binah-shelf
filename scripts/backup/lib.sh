#!/usr/bin/env bash
# Shared by dump.sh and restore-check.sh (story 13-04). The repository and its Actions logs are
# public: nothing here ever prints a connection string, a row or a key.

fail() {
  echo "backup: FAILED: $*" >&2
  exit 1
}

need_vars() {
  local name missing=()
  for name in "$@"; do
    [ -n "${!name:-}" ] || missing+=("$name")
  done
  [ ${#missing[@]} -eq 0 ] || fail "missing variables: ${missing[*]}"
}

need_tools() {
  local tool
  for tool in "$@"; do
    command -v "$tool" > /dev/null || fail "missing tool: $tool"
  done
}

# A PostgreSQL error can quote a host, a user or a whole row (« Key (email)=(…) already exists »),
# so its text stays hidden. Only these fixed labels come out of it.
show_errors() { # show_errors <file>
  local label
  if [ "${BACKUP_SHOW_ERRORS:-0}" = 1 ]; then # by hand only, never in a workflow
    cat "$1" >&2
    return
  fi
  for label in 'password authentication failed' 'could not translate host name' 'Connection refused' \
    'timeout expired' 'server version mismatch' 'permission denied' 'no identity matched' \
    'failed to decrypt' 'input file is too short' 'does not appear to be a valid archive' \
    'already exists' 'does not exist' 'No space left on device'; do
    if grep -qiF -- "$label" "$1"; then echo "backup: cause: $label" >&2; fi
  done
  echo "backup: the tool's own message is hidden (public log); run by hand with BACKUP_SHOW_ERRORS=1." >&2
}

sql() { # sql <url> <query>
  # shellcheck disable=SC2154 # work: the temporary directory of the caller
  psql "$1" -X -A -t -q -v ON_ERROR_STOP=1 -c "$2" 2> "$work/psql.err" || {
    show_errors "$work/psql.err"
    return 1
  }
}

count_tables() { # count_tables <url>
  sql "$1" "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
}

# Cloudflare R2 speaks S3; the newer default checksums of the AWS CLI are not all supported by it.
s3() {
  AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
    AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required \
    AWS_RESPONSE_CHECKSUM_VALIDATION=when_required \
    aws --endpoint-url "$R2_ENDPOINT" "$@"
}

# shellcheck disable=SC2034 # used by the scripts that source this file
R2_VARIABLES=(R2_ENDPOINT R2_BUCKET R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY)
