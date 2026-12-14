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

for (const [file, what, rule] of [
  ['apps/api/src/notifications/imports-a-domain.ts', 'notifications imports a domain module', /notifications-boundaries/],
  ['apps/api/src/shelf/imports-requests-internals.ts', 'a module imports the internals of requests', /requests-public-only/],
  ['apps/api/src/requests/imports-notifications-internals.ts', 'requests imports the internals of notifications', /notifications-public-only/],
  ['apps/api/src/requests/imports-orders.ts', 'requests imports orders', /requests-boundaries/],
]) {
  test(`lint:deps fails when ${what} (story 11-01), naming the rule`, () => {
    const r = cruiseFixture(file);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stdout, rule);
  });
}

for (const [file, what, rule] of [
  ['apps/api/src/shelf/imports-listings.ts', 'shelf imports listings internals', /shelf-boundaries/],
  ['apps/api/src/shelf/imports-inventory.ts', 'shelf imports inventory internals', /shelf-boundaries/],
  ['apps/api/src/requests/imports-shelf-internals.ts', 'a module imports the internals of shelf', /shelf-public-only/],
]) {
  test(`lint:deps fails when ${what} (story 11-06), naming the rule`, () => {
    const r = cruiseFixture(file);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stdout, rule);
  });
}

for (const [file, what, rule] of [
  ['apps/api/src/meta-webhook/imports-a-domain.ts', 'meta-webhook imports a domain module', /meta-webhook-boundaries/],
  ['apps/api/src/notifications/imports-meta-webhook-internals.ts', 'a domain imports the internals of meta-webhook', /meta-webhook-public-only/],
]) {
  test(`lint:deps fails when ${what} (story 11-02), naming the rule`, () => {
    const r = cruiseFixture(file);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stdout, rule);
  });
}

for (const [file, what, rule] of [
  ['apps/api/src/home/imports-listings.ts', 'home imports listings internals', /home-boundaries/],
  ['apps/api/src/home/imports-orders-internals.ts', 'home imports orders internals', /home-boundaries/],
  ['apps/api/src/shelf/imports-home.ts', 'a module imports home, even its public seam', /home-no-importers/],
  ['apps/api/src/requests/imports-home-internals.ts', 'a module imports home internals', /home-no-importers/],
]) {
  test(`lint:deps fails when ${what} (story 11-07), naming the rule`, () => {
    const r = cruiseFixture(file);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stdout, rule);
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

for (const [file, what] of [
  ['apps/web/imports-e2e-tests.ts', 'apps/web imports the E2E bench'],
  ['packages/shared/imports-e2e-tests.ts', 'a shared package imports the E2E bench'],
]) {
  test(`lint:deps fails when ${what}, naming the rule`, () => {
    const r = cruiseFixture(file);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stdout, /nothing-imports-e2e-tests/);
  });
}

test('lint:deps lets only the E2E bench open a database among packages (story 14-07)', () => {
  const bench = cruiseFixture('packages/e2e-tests/prepares-its-database.ts');
  assert.equal(bench.status, 0, bench.stdout);
  const shared = cruiseFixture('packages/shared/opens-a-connection.ts');
  assert.notEqual(shared.status, 0, shared.stdout);
  assert.match(shared.stdout, /packages-no-database/);
});

test('lint:deps passes on the real tree', () => {
  const r = spawnSync(DEPCRUISE, ['apps', 'packages', '--config', '.dependency-cruiser.cjs'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
