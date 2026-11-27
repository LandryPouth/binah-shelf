import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/boundaries/', import.meta.url));
const DEPCRUISE = fileURLToPath(new URL('../node_modules/.bin/depcruise', import.meta.url));

test('lint:deps fails when apps/web imports the database client, naming the rule', () => {
  const r = spawnSync(DEPCRUISE, ['apps', '--config', `${ROOT}.dependency-cruiser.cjs`], {
    cwd: FIXTURES,
    encoding: 'utf8',
  });
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stdout, /web-no-database/);
});

test('lint:deps passes on the real tree', () => {
  const r = spawnSync(DEPCRUISE, ['apps', 'packages', '--config', '.dependency-cruiser.cjs'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
