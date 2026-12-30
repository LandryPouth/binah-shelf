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
  psql: `echo "psql $* [pw=\${PGPASSWORD:-}]" >> "$STUB_DIR/calls.log"
q="\${@: -1}"
case "$q" in
  *'ALTER SYSTEM'* | *pg_reload_conf*) [ -z "\${STUB_NOT_SUPERUSER:-}" ] || { echo 'ERROR: permission denied' >&2; exit 1; } ;;
  'SHOW log_min'*) echo "\${STUB_LOG_LEVEL:-panic}" ;;
  *information_schema*) if [ -f "$STUB_DIR/restored" ]; then echo "\${STUB_TABLES:-58}"
    elif [[ "$1" == *target* ]]; then echo "\${STUB_PRESENT:-0}"; else echo 58; fi ;;
  *_prisma_migrations*) echo "\${STUB_APPLIED:-${LAST}}" ;;
  *'"User"'*) echo "\${STUB_USERS:-3}" ;;
  *) echo "\${STUB_ROWS:-3}" ;;
esac`,
  pg_dump: `echo "pg_dump $* [pw=\${PGPASSWORD:-}]" >> "$STUB_DIR/calls.log"
[ -n "\${STUB_DUMP_ERROR:-}" ] && { echo 'ERROR: Key (email)=(reader@example.invalid) ${SECRET_URL} permission denied' >&2; exit 1; }
[ -n "\${STUB_DUMP_EMPTY:-}" ] && exit 0
printf 'PGDMP fake'`,
  pg_restore: `echo "pg_restore $* [pw=\${PGPASSWORD:-}]" >> "$STUB_DIR/calls.log"
if [ "$1" = --list ]; then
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
    [ -n "\${STUB_AWS_ERROR:-}" ] && { echo 'upload failed: An error occurred (AccessDenied) for reader@example.invalid' >&2; exit 1; }
    echo "aws cp $src $dst $*" >> "$STUB_DIR/calls.log"
    case $src in
      s3://*) cp "$STUB_DIR/bucket/\${src#s3://*/}" "$dst" ;;
      *) k=\${dst#s3://*/}; mkdir -p "$(dirname "$STUB_DIR/bucket/$k")"; cp "$src" "$STUB_DIR/bucket/$k" ;;
    esac ;;
  's3api head-object') while [ $# -gt 0 ]; do case $1 in --key) k=$2 ;; --query) q=$2 ;; esac; shift; done
    case $q in
      ContentLength) echo "\${STUB_STORED:-$(wc -c < "$STUB_DIR/bucket/$k")}" ;;
      Metadata.migration) echo "\${STUB_MIGRATION:-${LAST}}" ;;
      *) echo 58 ;;
    esac ;;
  's3api list-objects-v2') (cd "$STUB_DIR/bucket" && find . -type f -printf '%P\\t'); echo ;;
esac`,
  // Like the real one: only the --json fields come out, then the --jq filter applies; --app
  // github-actions finds no issue the workflows open (seen on public repositories).
  gh: `echo "$*" >> "$STUB_DIR/gh.log"
[ "$2" = list ] || exit 0
app= fields= filter=.
while [ $# -gt 0 ]; do case $1 in --app) app=1 ;; --json) fields=$2 ;; --jq) filter=$2 ;; esac; shift; done
issues='[]'
[ -n "$app" ] || [ ! -f "$STUB_DIR/issues.json" ] || issues=$(cat "$STUB_DIR/issues.json")
jq --arg f "$fields" 'map(. as $i | reduce ($f | split(","))[] as $k ({}; .[$k] = $i[$k]))' <<< "$issues" | jq -r "$filter"`,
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

const REPORT = { GH_TOKEN: 't', GH_REPO: 'o/r', ISSUE_TITLE: 'Nightly backup failed', RUN_URL: 'https://example.invalid/1' };
const issue = (number, login, title = REPORT.ISSUE_TITLE) => ({ number, title, author: { login } });
function report(issues) {
  const dir = sandbox();
  writeFileSync(join(dir, 'issues.json'), JSON.stringify(issues));
  const r = run('report-failure.sh', dir, REPORT);
  assert.equal(r.status, 0, r.out);
  return readFileSync(join(dir, 'gh.log'), 'utf8');
}

test('a failed run opens one issue, then comments on it', () => {
  assert.match(report([]), /issue create --title Nightly backup failed/);
  const log = report([
    issue(9, 'outsider'),
    issue(8, 'app/github-actions', 'Backup restore test failed'),
    issue(7, 'app/github-actions'),
  ]);
  assert.match(log, /issue comment 7 /);
  assert.doesNotMatch(log, /issue create/);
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

const calls = (dir) => readFileSync(join(dir, 'calls.log'), 'utf8');
const workflow = (file) => readFileSync(join(ROOT, '.github/workflows', file), 'utf8');
const runbook = () => readFileSync(join(ROOT, 'docs/ops/backups.md'), 'utf8');

test('restore: the server log is silenced before any row reaches it', () => {
  const dir = sandbox();
  stored(dir);
  const r = restore(dir, { RESTORE_SILENCE_SERVER_LOG: '1' });
  assert.equal(r.status, 0, r.out);
  const log = calls(dir);
  for (const setting of ['log_min_messages', 'log_min_error_statement']) {
    const at = log.indexOf(`ALTER SYSTEM SET ${setting} = 'panic'`);
    assert.ok(at >= 0 && at < log.indexOf('pg_restore '), log);
  }
  assert.match(workflow('backup-restore-test.yml'), /RESTORE_SILENCE_SERVER_LOG: "1"/);
});

for (const [name, env] of [
  ['the role may not change it', { STUB_NOT_SUPERUSER: '1' }],
  ['the setting does not take', { STUB_LOG_LEVEL: 'warning' }],
]) {
  test(`restore: nothing is restored when the server log cannot be silenced: ${name}`, () => {
    const dir = sandbox();
    stored(dir);
    refused(restore(dir, { RESTORE_SILENCE_SERVER_LOG: '1', ...env }), /server log/);
    assert.doesNotMatch(calls(dir), /pg_restore /);
  });
}

test('dump: a second run the same day keeps the first copy, and the restore takes the later one', () => {
  const dir = sandbox();
  stored(dir, `${today}.dump.age`, 'age-ok\nfirst copy');
  const r = dump(dir);
  assert.equal(r.status, 0, r.out);
  assert.equal(readFileSync(join(dir, 'bucket/binah', `${today}.dump.age`), 'utf8'), 'age-ok\nfirst copy');
  const second = r.out.match(new RegExp(`uploaded (binah/${today}T\\d{6}Z\\.dump\\.age)`))?.[1];
  assert.ok(second, r.out);
  const checked = restore(dir);
  assert.equal(checked.status, 0, checked.out);
  assert.ok(checked.out.includes(`restoring ${second}`), checked.out);
});

test('dump: the last migration is recorded with the object', () => {
  const dir = sandbox();
  assert.equal(dump(dir).status, 0);
  assert.match(calls(dir), new RegExp(`--metadata tables=58,migration=${LAST}`));
});

test('restore: a dump older than a merged migration passes and says how far behind it is', () => {
  const dir = sandbox();
  stored(dir);
  const older = '20260101000000_first';
  const r = restore(dir, { STUB_MIGRATION: older, STUB_APPLIED: older });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /1 migration\(s\) behind/);
  const foreign = sandbox();
  stored(foreign);
  const unknown = '20260103000000_elsewhere';
  refused(restore(foreign, { STUB_MIGRATION: unknown, STUB_APPLIED: unknown }), /not one of the repository/);
});

test('restore: a backup that is too old names the way to restore it anyway', () => {
  const dir = sandbox();
  stored(dir, '2020-01-01.dump.age');
  refused(restore(dir), /BACKUP_OBJECT_KEY=binah\/2020-01-01\.dump\.age/);
  assert.match(runbook(), /trop ancienne[\s\S]*BACKUP_OBJECT_KEY/);
});

test("the storage's error messages stay out of the log", () => {
  const r = dump(sandbox(), { STUB_AWS_ERROR: '1' });
  refused(r, /cause: AccessDenied/);
});

test('connection passwords reach the tools by the environment, never as arguments', () => {
  const dir = sandbox();
  assert.equal(dump(dir, { BACKUP_DATABASE_URL: 'postgresql://backup:s3cret%40pw@db.example.invalid/binah?sslmode=require' }).status, 0);
  assert.equal(restore(dir, { RESTORE_DATABASE_URL: 'postgres://postgres:s3cretpw@localhost/target' }).status, 0);
  const log = calls(dir);
  for (const line of log.split('\n').filter((l) => /^(psql|pg_dump|pg_restore) .*(example|localhost)/.test(l))) {
    assert.doesNotMatch(line.replace(/\[pw=.*$/, ''), /s3cret/);
  }
  assert.match(log, /pg_dump .*postgresql:\/\/backup@db\.example\.invalid\/binah\?sslmode=require \[pw=s3cret@pw\]/);
  assert.match(log, /pg_restore .*postgres:\/\/postgres@localhost\/target \[pw=s3cretpw\]/);
});

test("an outsider's issue with the same title does not swallow the alert", () => {
  assert.match(report([issue(9, 'outsider')]), /issue create/);
});

test('scheduled runs wait for BACKUP_ENABLED, both workflows read their secrets from the environment', () => {
  for (const file of ['backup.yml', 'backup-restore-test.yml']) {
    const text = workflow(file);
    assert.match(text, /if: github\.event_name == 'workflow_dispatch' \|\| vars\.BACKUP_ENABLED == 'true'/);
    assert.match(text, /result != 'skipped'/);
    assert.match(text, /needs\.gate\.result == 'failure'/);
    assert.match(text, /\n    environment: backup\n/);
  }
});

// The gate job's own script, taken from the workflow and run as GitHub runs it.
function gate(file, value, event) {
  const job = workflow(file).match(/\n  gate:\n([\s\S]*?)\n\n  [\w-]+:\n/)?.[1];
  assert.ok(job, `${file} has no gate job`);
  assert.match(job, /BACKUP_ENABLED: \$\{\{ vars\.BACKUP_ENABLED \}\}\n {10}EVENT: \$\{\{ github\.event_name \}\}/);
  assert.doesNotMatch(job, /\n    if:/);
  const script = job.match(/\n {8}run: \|\n((?: {10}.*(?:\n|$))+)/)[1].replace(/^ {10}/gm, '');
  const summary = join(sandbox(), 'summary');
  writeFileSync(summary, '');
  const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, BACKUP_ENABLED: value, EVENT: event, GITHUB_STEP_SUMMARY: summary },
  });
  return { status: r.status, out: r.stdout + r.stderr, summary: readFileSync(summary, 'utf8') };
}

test('the gate says when the schedules are off and fails on a value that is not true', () => {
  for (const file of ['backup.yml', 'backup-restore-test.yml']) {
    for (const value of ['true', 'TRUE']) { // GitHub compares strings without case
      const on = gate(file, value, 'schedule');
      assert.equal(on.status, 0, on.out);
      assert.doesNotMatch(on.out + on.summary, /::warning|::error|BACKUP_ENABLED/);
    }
    for (const event of ['schedule', 'workflow_dispatch']) {
      const unset = gate(file, '', event);
      assert.equal(unset.status, 0, unset.out);
      assert.match(unset.out, /::warning::.*BACKUP_ENABLED/);
      assert.match(unset.summary, /BACKUP_ENABLED/);
      for (const value of ['1', 'yes', 'false', 'true ', ' true']) {
        const wrong = gate(file, value, event);
        assert.equal(wrong.status, 1, `${file} ${event} '${value}': ${wrong.out}`);
        assert.match(wrong.out, /::error::.*BACKUP_ENABLED/);
      }
    }
  }
});

test('a connection URL that cannot be split stops the script before any tool sees it', () => {
  for (const url of [
    'postgresql://backup:ab/s3cretpw@db.example.invalid/binah',
    'postgresql://backup:ab?s3cretpw@db.example.invalid/binah',
    'postgresql://backup:ab@s3cretpw@db.example.invalid/binah',
    'postgresql://backup:s3cretpw%zz@db.example.invalid/binah',
    'postgresql://backup:s3cretpw%@db.example.invalid/binah',
    'host=db.example.invalid password=s3cretpw',
  ]) {
    const dir = sandbox();
    refused(dump(dir, { BACKUP_DATABASE_URL: url }), /connection URL cannot be split/);
    assert.equal(existsSync(join(dir, 'calls.log')), false, url);
  }
});

test('a password keeps its backslashes, and one given by the environment is left alone', () => {
  const dir = sandbox();
  const r = dump(dir, { BACKUP_DATABASE_URL: String.raw`postgresql://backup:a\tb%41\\@db.example.invalid/binah` });
  assert.equal(r.status, 0, r.out);
  assert.ok(calls(dir).includes(String.raw`[pw=a\tbA\\]`), calls(dir));
  const other = sandbox();
  stored(other);
  const checked = restore(other, { RESTORE_DATABASE_URL: 'postgresql://owner@localhost/target', PGPASSWORD: 'fromenv' });
  assert.equal(checked.status, 0, checked.out);
  assert.match(calls(other), /pg_restore .*owner@localhost\/target \[pw=fromenv\]/);
});

test("the runbook never puts the owner's password in a command's arguments", () => {
  assert.doesNotMatch(runbook(), /(psql|migrate).*"\$DATABASE_URL"/);
});

test('the restore test has its own read-only token and a database image pinned by digest', () => {
  const text = workflow('backup-restore-test.yml');
  assert.match(text, /R2_ACCESS_KEY_ID: \$\{\{ secrets\.R2_READ_ACCESS_KEY_ID \}\}/);
  assert.match(text, /R2_SECRET_ACCESS_KEY: \$\{\{ secrets\.R2_READ_SECRET_ACCESS_KEY \}\}/);
  assert.match(text, /image: postgres:17-alpine@sha256:[0-9a-f]{64}\n/);
  assert.match(runbook(), /r2 bucket lock add/);
});

test('the backup role refuses an existing role with rights of its own', () => {
  const sql = readFileSync(join(ROOT, 'apps/api/prisma/sql/backup-role.sql'), 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /r\.rolsuper OR r\.rolcreatedb OR r\.rolcreaterole OR r\.rolreplication OR r\.rolbypassrls[\s\S]*pg_auth_members[\s\S]*RAISE EXCEPTION/);
});

test('the backup role refuses an existing role that owns objects or can write', () => {
  const sql = readFileSync(join(ROOT, 'apps/api/prisma/sql/backup-role.sql'), 'utf8').replace(/--.*$/gm, '');
  const before = sql.slice(0, sql.indexOf('GRANT'));
  for (const check of ['pg_shdepend', 'has_table_privilege', 'has_any_column_privilege', 'has_sequence_privilege', 'has_schema_privilege', 'pg_default_acl']) {
    assert.ok(before.includes(check), check);
  }
});

test('the backup role is granted reading only', () => {
  const sql = readFileSync(join(ROOT, 'apps/api/prisma/sql/backup-role.sql'), 'utf8').replace(/--.*$/gm, '');
  const grants = [...sql.matchAll(/\bGRANT\s+(.+?)\s+ON\b/gi)].map((m) => m[1].toUpperCase());
  assert.ok(grants.length >= 5);
  for (const grant of grants) assert.match(grant, /^(SELECT|USAGE)$/);
  assert.doesNotMatch(sql, /PASSWORD\s+'|(?<!NO)SUPERUSER|GRANT\s+\w+\s+TO/i);
});
