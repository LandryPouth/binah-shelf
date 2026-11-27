import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const GUARD = fileURLToPath(new URL('./db-guard.mjs', import.meta.url));

function runGuard(env) {
  return spawnSync(process.execPath, [GUARD], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
}

test('accepts a local DATABASE_URL without DIRECT_URL', () => {
  const r = runGuard({ DATABASE_URL: 'postgresql://postgres:password@localhost:5433/binah' });
  assert.equal(r.status, 0, r.stderr);
});

test('refuses a remote DATABASE_URL', () => {
  const r = runGuard({ DATABASE_URL: 'postgresql://u:p@db.example.com:5432/binah' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /non local/);
});

test('refuses a remote DIRECT_URL when it is set', () => {
  const r = runGuard({
    DATABASE_URL: 'postgresql://postgres:password@localhost:5433/binah',
    DIRECT_URL: 'postgresql://u:p@db.example.com:5432/binah',
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /DIRECT_URL/);
});
