// Story 13-04: the backup scripts never report success on a failure. PostgreSQL, age, the storage
// and gh are stand-ins here; the real round trip is in the story's Result.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SECRET_URL = 'postgresql://backup:s3cretpw@db.example.invalid:5432/binah';
const LAST = '20260102000000_last';

const STUBS = {
  // Answers by the query: STUB_USERS, STUB_PRESENT (tables in the target before a restore),
  // STUB_TABLES (after), STUB_APPLIED, STUB_ROWS.
  psql: `q="\${@: -1}"
case "$q" in
  *information_schema*) if [ -f "$STUB_DIR/restored" ]; then echo "\${STUB_TABLES:-58}"
    elif [[ "$1" == *target* ]]; then echo "\${STUB_PRESENT:-0}"; else echo 58; fi ;;
  *_prisma_migrations*) echo "\${STUB_APPLIED:-${LAST}}" ;;
  *'"User"'*) echo "\${STUB_USERS:-3}" ;;
  *) echo "\${STUB_ROWS:-3}" ;;
esac`,
  pg_dump: `[ -n "\${STUB_DUMP_ERROR:-}" ] && { echo 'ERROR: Key (email)=(reader@example.invalid) ${SECRET_URL} permission denied' >&2; exit 1; }
[ -n "\${STUB_DUMP_EMPTY:-}" ] && exit 0
printf 'PGDMP fake'`,
  pg_restore: `if [ "$1" = --list ]; then
  data=$(cat); [ -n "$data" ] || { echo 'input file is too short' >&2; exit 1; }
  for t in User Order Listing _prisma_migrations; do
    [ "$t" = "\${STUB_NO_TABLE:-}" ] || echo "1; 0 0 TABLE DATA public $t owner"
  done
else
  cat > /dev/null; [ -n "\${STUB_RESTORE_ERROR:-}" ] && exit 1; touch "$STUB_DIR/restored"
fi`,
  // « Encryption » is a header line; only KEY-ok opens it.
  age: `if [ "$1" = -d ]; then grep -q '^KEY-ok' "$3" || { echo 'no identity matched' >&2; exit 1; }
  head -n1 "$4" | grep -q '^age-ok' || { echo 'failed to decrypt' >&2; exit 1; }; tail -n +2 "$4"
else [ "$2" = age1ok ] || { echo 'bad recipient' >&2; exit 1; }; { echo age-ok; cat; } > "$4"; fi`,
  aws: `shift 2; cmd="$1 $2"; shift 2
case "$cmd" in
  's3 cp') src=$1 dst=$2
    [ -n "\${STUB_AWS_ERROR:-}" ] && { echo 'upload failed' >&2; exit 1; }
    case $src in
      s3://*) cp "$STUB_DIR/bucket/\${src#s3://*/}" "$dst" ;;
      *) k=\${dst#s3://*/}; mkdir -p "$(dirname "$STUB_DIR/bucket/$k")"; cp "$src" "$STUB_DIR/bucket/$k" ;;
    esac ;;
  's3api head-object') while [ $# -gt 0 ]; do case $1 in --key) k=$2 ;; --query) q=$2 ;; esac; shift; done
    if [ "$q" = ContentLength ]; then echo "\${STUB_STORED:-$(wc -c < "$STUB_DIR/bucket/$k")}"; else echo 58; fi ;;
  's3api list-objects-v2') (cd "$STUB_DIR/bucket" && find . -type f -printf '%P\\t'); echo ;;
esac`,
  gh: `echo "$*" >> "$STUB_DIR/gh.log"
[ "$2" = list ] && echo "\${STUB_ISSUE:-}"
exit 0`,
};

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'backup-'));
  mkdirSync(join(dir, 'bin'));
  mkdirSync(join(dir, 'bucket/binah'), { recursive: true });
  mkdirSync(join(dir, 'migrations', '20260101000000_first'), { recursive: true });
  mkdirSync(join(dir, 'migrations', LAST));
  for (const [name, body] of Object.entries(STUBS)) {
    writeFileSync(join(dir, 'bin', name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(dir, 'bin', name), 0o755);
  }
  return dir;
}

function run(script, dir, env = {}) {
  const r = spawnSync('bash', [join(ROOT, 'scripts/backup', script)], {
    encoding: 'utf8',
    timeout: 30_000,
    env: {
      PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
      STUB_DIR: dir,
      R2_ENDPOINT: 'https://storage.example.invalid',
      R2_BUCKET: 'bucket',
      R2_ACCESS_KEY_ID: 'id',
      R2_SECRET_ACCESS_KEY: 'key',
      ...env,
    },
  });
  return { status: r.status, out: r.stdout + r.stderr };
}

const today = new Date().toISOString().slice(0, 10);
const dump = (dir, env) =>
  run('dump.sh', dir, { BACKUP_DATABASE_URL: SECRET_URL, BACKUP_AGE_RECIPIENT: 'age1ok', ...env });
const restore = (dir, env) =>
  run('restore-check.sh', dir, {
    RESTORE_DATABASE_URL: 'postgresql://postgres:password@localhost:5432/target',
    BACKUP_AGE_IDENTITY: 'KEY-ok',
    MIGRATIONS_DIR: join(dir, 'migrations'),
    ...env,
  });
const stored = (dir, name = `${today}.dump.age`, text = 'age-ok\nPGDMP fake') =>
  writeFileSync(join(dir, 'bucket/binah', name), text);
const uploaded = (dir) => existsSync(join(dir, 'bucket/binah', `${today}.dump.age`));

function refused(result, message) {
  assert.notEqual(result.status, 0, result.out);
  assert.match(result.out, message);
  assert.doesNotMatch(result.out, /s3cretpw|db\.example|reader@|backup: (uploaded|restore checked)/);
}

test('a good dump is uploaded encrypted under the date', () => {
  const dir = sandbox();
  const r = dump(dir);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, new RegExp(`uploaded binah/${today}\\.dump\\.age`));
  assert.match(readFileSync(join(dir, 'bucket/binah', `${today}.dump.age`), 'utf8'), /^age-ok\n/);
});

for (const [name, env, message] of [
  ['pg_dump fails, its message kept out of the log', { STUB_DUMP_ERROR: '1' }, /cause: permission denied[\s\S]*nothing uploaded/],
  ['pg_dump writes nothing', { STUB_DUMP_EMPTY: '1' }, /empty or unreadable/],
  ['a table has no data entry', { STUB_NO_TABLE: 'Order' }, /no data for table Order/],
  ['the database has no user', { STUB_USERS: '0' }, /holds no user/],
  ['age refuses the recipient', { BACKUP_AGE_RECIPIENT: 'nope' }, /age failed/],
  ['the recipient is missing', { BACKUP_AGE_RECIPIENT: '' }, /missing variables: BACKUP_AGE_RECIPIENT/],
]) {
  test(`dump: nothing is uploaded when ${name}`, () => {
    const dir = sandbox();
    refused(dump(dir, env), message);
    assert.equal(uploaded(dir), false);
  });
}

test('dump: an upload error or a short object fails', () => {
  refused(dump(sandbox(), { STUB_AWS_ERROR: '1' }), /upload failed/);
  refused(dump(sandbox(), { STUB_STORED: '1' }), /the stored object has 1 bytes/);
});

test('restore: the latest nightly object is restored and checked', () => {
  const dir = sandbox();
  stored(dir);
  stored(dir, '2020-01-01.dump.age', 'corrupted');
  const r = restore(dir);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, new RegExp(`restoring binah/${today}[\\s\\S]*restore checked: 58 tables`));
});

for (const [name, env, message] of [
  ['the key is wrong', { BACKUP_AGE_IDENTITY: 'KEY-other' }, /cause: no identity matched/],
  ['pg_restore fails', { STUB_RESTORE_ERROR: '1' }, /decryption or restore failed/],
  ['the table count differs', { STUB_TABLES: '57' }, /57 tables restored, 58 when the dump was taken/],
  ['the last migration is not the repository one', { STUB_APPLIED: '20260101000000_first' }, /last migration restored/],
  ['a checked table is empty', { STUB_ROWS: '0' }, /table Order is empty/],
  ['the target database is not empty', { STUB_PRESENT: '4' }, /not empty \(4 tables\)/],
]) {
  test(`restore: fails when ${name}`, () => {
    const dir = sandbox();
    stored(dir);
    refused(restore(dir, env), message);
  });
}

test('restore: fails on a corrupted or empty object, an empty bucket and a stale backup', () => {
  const corrupted = sandbox();
  stored(corrupted, 'broken', 'garbage');
  refused(restore(corrupted, { BACKUP_OBJECT_KEY: 'binah/broken' }), /cause: failed to decrypt/);
  const empty = sandbox();
  stored(empty, `${today}.dump.age`, '');
  refused(restore(empty), /backup file is empty/);
  refused(restore(sandbox()), /no backup in the bucket/);
  const stale = sandbox();
  stored(stale, '2020-01-01.dump.age');
  refused(restore(stale), /too old/);
});

test('a failed run opens one issue, then comments on it', () => {
  const env = { GH_TOKEN: 't', GH_REPO: 'o/r', ISSUE_TITLE: 'Nightly backup failed', RUN_URL: 'https://example.invalid/1' };
  const first = sandbox();
  assert.equal(run('report-failure.sh', first, env).status, 0);
  assert.match(readFileSync(join(first, 'gh.log'), 'utf8'), /issue create --title Nightly backup failed/);
  const again = sandbox();
  assert.equal(run('report-failure.sh', again, { ...env, STUB_ISSUE: '7' }).status, 0);
  assert.match(readFileSync(join(again, 'gh.log'), 'utf8'), /issue comment 7/);
});

test('the backup workflows pin their actions, run the scripts and report a failure', () => {
  for (const [file, script] of [
    ['backup.yml', 'dump.sh'],
    ['backup-restore-test.yml', 'restore-check.sh'],
  ]) {
    const text = readFileSync(join(ROOT, '.github/workflows', file), 'utf8');
    const refs = [...text.matchAll(/uses:\s*[^@\s]+@(\S+)/g)];
    assert.ok(refs.length > 0);
    for (const [, ref] of refs) assert.match(ref, /^[0-9a-f]{40}$/);
    assert.match(text, new RegExp(`run: scripts/backup/${script}`));
    assert.match(text, /result != 'success'[\s\S]*issues: write[\s\S]*report-failure\.sh/);
    assert.doesNotMatch(text, /upload-artifact|BACKUP_SHOW_ERRORS/);
  }
});

test('the backup role is granted reading only', () => {
  const sql = readFileSync(join(ROOT, 'apps/api/prisma/sql/backup-role.sql'), 'utf8').replace(/--.*$/gm, '');
  const grants = [...sql.matchAll(/\bGRANT\s+(.+?)\s+ON\b/gi)].map((m) => m[1].toUpperCase());
  assert.ok(grants.length >= 5);
  for (const grant of grants) assert.match(grant, /^(SELECT|USAGE)$/);
  assert.doesNotMatch(sql, /PASSWORD\s+'|(?<!NO)SUPERUSER|GRANT\s+\w+\s+TO/i);
});
