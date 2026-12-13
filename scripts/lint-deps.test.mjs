import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/boundaries/', import.meta.url));
const DEPCRUISE = fileURLToPath(new URL('../node_modules/.bin/depcruise', import.meta.url));

function cruiseFixture(file) {
  return spawnSync(DEPCRUISE, [file, '--config', `${ROOT}.dependency-cruiser.cjs`], {
    cwd: FIXTURES,
    encoding: 'utf8',
  });
}

for (const [file, what] of [
  ['apps/web/reads-the-database.ts', '@prisma/client'],
  ['apps/web/imports-the-generated-client.ts', 'the API generated Prisma client'],
  ['apps/web/imports-a-sql-driver.ts', 'a SQL driver (postgres)'],
  ['apps/web/reaches-a-driver-through-a-package.ts', 'a package that opens a connection (pg)'],
]) {
  test(`lint:deps fails when apps/web imports ${what}, naming the rule`, () => {
    const r = cruiseFixture(file);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stdout, /(web|packages)-no-database/);
  });
}

for (const [file, what] of [
  ['apps/api/src/seller/imports-admin.ts', 'the seller space imports the admin space'],
  ['apps/api/src/admin/imports-seller.ts', 'the admin space imports the seller space'],
]) {
  test(`lint:deps fails when ${what}, naming the rule`, () => {
    const r = cruiseFixture(file);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stdout, /privileged-spaces-separate/);
  });
}

for (const [file, what] of [
  ['apps/api/src/catalog/reaches-cloudinary.ts', 'catalog imports the Cloudinary client'],
  ['apps/api/src/catalog/covers/reaches-cloudinary.ts', 'catalog/covers imports the Cloudinary client'],
]) {
  test(`lint:deps fails when ${what}, naming the rule`, () => {
    const r = cruiseFixture(file);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stdout, /images-via-listings-only/);
  });
}

test('lint:deps passes on the real tree', () => {
  const r = spawnSync(DEPCRUISE, ['apps', 'packages', '--config', '.dependency-cruiser.cjs'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
