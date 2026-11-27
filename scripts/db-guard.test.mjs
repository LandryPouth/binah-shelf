import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDatabaseTargets } from './db-guard.mjs';

const GUARD = fileURLToPath(new URL('./db-guard.mjs', import.meta.url));
const SCRATCH = mkdtempSync(join(tmpdir(), 'db-guard-'));
// Tests never read the developer's apps/api/.env: they pass their own file.
const NO_ENV_FILE = join(SCRATCH, 'absent.env');
const LOCAL = 'postgresql://postgres:password@localhost:5433/binah';
const REMOTE = 'postgresql://u:p@db.example.com:5432/binah';

test('accepts a local DATABASE_URL without DIRECT_URL', () => {
  assert.deepEqual(checkDatabaseTargets({ DATABASE_URL: LOCAL }, NO_ENV_FILE), []);
});

test('refuses a missing DATABASE_URL', () => {
  assert.match(checkDatabaseTargets({}, NO_ENV_FILE).join('\n'), /DATABASE_URL introuvable/);
});

test('refuses a remote DATABASE_URL', () => {
  assert.match(checkDatabaseTargets({ DATABASE_URL: REMOTE }, NO_ENV_FILE).join('\n'), /non local/);
});

test('refuses a remote DIRECT_URL when it is set', () => {
  assert.match(checkDatabaseTargets({ DATABASE_URL: LOCAL, DIRECT_URL: REMOTE }, NO_ENV_FILE).join('\n'), /DIRECT_URL/);
});

test('reads the API env file when the variables are not exported', () => {
  const file = join(SCRATCH, 'remote-direct.env');
  writeFileSync(file, `DATABASE_URL="${LOCAL}"\nDIRECT_URL="${REMOTE}"\n`);
  assert.match(checkDatabaseTargets({}, file).join('\n'), /DIRECT_URL/);
});

test('the command exits 1 and runs nothing on a remote target', () => {
  const r = spawnSync(process.execPath, [GUARD], {
    env: { PATH: process.env.PATH, DATABASE_URL: REMOTE },
    encoding: 'utf8',
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /aucune commande db:\* n’a été lancée/);
});

test('accepts the IPv6 loopback, written in brackets in a URL', () => {
  assert.deepEqual(checkDatabaseTargets({ DATABASE_URL: 'postgresql://u:p@[::1]:5433/binah' }, NO_ENV_FILE), []);
});
