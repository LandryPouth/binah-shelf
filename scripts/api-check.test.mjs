import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { findBreakingChanges } from './openapi-breaking.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const committed = () => JSON.parse(readFileSync(join(ROOT, 'apps/api/openapi.json'), 'utf8'));

function spec(schemas, paths) {
  return { openapi: '3.0.0', paths, components: { schemas } };
}
const getOk = (ref) => ({
  get: { responses: { 200: { content: { 'application/json': { schema: { $ref: `#/components/schemas/${ref}` } } } } } },
});
const postBody = (ref) => ({
  post: {
    requestBody: { required: true, content: { 'application/json': { schema: { $ref: `#/components/schemas/${ref}` } } } },
    responses: { 201: { description: '' } },
  },
});
const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });

test('detects removed field: a property removed from a response DTO is breaking and named', () => {
  const before = committed();
  const after = structuredClone(before);
  delete after.components.schemas.BookPageDto.properties.title;
  after.components.schemas.BookPageDto.required = after.components.schemas.BookPageDto.required.filter((f) => f !== 'title');
  const changes = findBreakingChanges(before, after);
  assert.equal(changes.length, 1);
  assert.match(changes[0], /GET \/v1\/books\/\{slug\} 200/);
  assert.match(changes[0], /BookPageDto\.title/);
  assert.match(changes[0], /removed/);
});

test('a nested response field removed through a $ref is breaking', () => {
  const before = committed();
  const after = structuredClone(before);
  delete after.components.schemas.StoreSummaryDto.properties.district;
  const changes = findBreakingChanges(before, after);
  assert.ok(changes.some((c) => /StoreSummaryDto\.district/.test(c) && /removed/.test(c)), changes.join('\n'));
});

test('an identical spec and an added response field are not breaking', () => {
  const before = committed();
  assert.deepEqual(findBreakingChanges(before, structuredClone(before)), []);
  const after = structuredClone(before);
  after.components.schemas.BookPageDto.properties.subtitle = { type: 'string' };
  assert.deepEqual(findBreakingChanges(before, after), []);
});

test('a removed operation is breaking', () => {
  const before = spec({ A: obj({ a: { type: 'string' } }) }, { '/v1/a': getOk('A') });
  const after = spec({ A: obj({ a: { type: 'string' } }) }, {});
  assert.deepEqual(findBreakingChanges(before, after), ['GET /v1/a: operation removed']);
});

test('a changed response type, a response field turned optional or nullable are breaking', () => {
  const before = spec({ A: obj({ a: { type: 'string' }, b: { type: 'number' }, c: { type: 'string' } }) }, { '/v1/a': getOk('A') });
  const after = spec(
    { A: obj({ a: { type: 'number' }, b: { type: 'number' }, c: { type: 'string', nullable: true } }, ['a', 'c']) },
    { '/v1/a': getOk('A') },
  );
  const changes = findBreakingChanges(before, after);
  assert.ok(changes.some((c) => /A\.a: type changed from string to number/.test(c)), changes.join('\n'));
  assert.ok(changes.some((c) => /A\.b: no longer required/.test(c)), changes.join('\n'));
  assert.ok(changes.some((c) => /A\.c: became nullable/.test(c)), changes.join('\n'));
});

test('a new required request field or a removed request field is breaking; a new optional one is not', () => {
  const before = spec({ B: obj({ a: { type: 'string' } }) }, { '/v1/b': postBody('B') });
  const newRequired = spec({ B: obj({ a: { type: 'string' }, n: { type: 'string' } }) }, { '/v1/b': postBody('B') });
  assert.ok(findBreakingChanges(before, newRequired).some((c) => /POST \/v1\/b request: B\.n: new required field/.test(c)));
  const removed = spec({ B: obj({}, []) }, { '/v1/b': postBody('B') });
  assert.ok(findBreakingChanges(before, removed).some((c) => /B\.a: removed/.test(c)));
  const newOptional = spec({ B: obj({ a: { type: 'string' }, o: { type: 'string' } }, ['a']) }, { '/v1/b': postBody('B') });
  assert.deepEqual(findBreakingChanges(before, newOptional), []);
});

test('a removed success status or a new required parameter is breaking', () => {
  const before = spec({ A: obj({}) }, { '/v1/a': getOk('A') });
  const moved = spec({ A: obj({}) }, {
    '/v1/a': { get: { responses: { 201: { content: { 'application/json': { schema: { $ref: '#/components/schemas/A' } } } } } } },
  });
  assert.ok(findBreakingChanges(before, moved).some((c) => /GET \/v1\/a: response 200 removed/.test(c)));
  const param = structuredClone(before);
  param.paths['/v1/a'].get.parameters = [{ name: 'q', in: 'query', required: true, schema: { type: 'string' } }];
  assert.ok(findBreakingChanges(before, param).some((c) => /GET \/v1\/a: new required query parameter q/.test(c)));
});

test('pnpm run api:check fails naming the breaking change when a response field is removed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'api-check-'));
  const fresh = committed();
  delete fresh.components.schemas.BookPageDto.properties.title;
  const freshPath = join(dir, 'openapi.json');
  writeFileSync(freshPath, JSON.stringify(fresh));
  const r = spawnSync(process.execPath, ['scripts/api-check.mjs', '--fresh', freshPath], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /breaking/i);
  assert.match(r.stderr, /BookPageDto\.title: removed/);
});

test('api:check passes when the fresh spec matches the committed one and the client is up to date', () => {
  const r = spawnSync(process.execPath, ['scripts/api-check.mjs', '--fresh', join(ROOT, 'apps/api/openapi.json')], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('api:check fails on a non-breaking but uncommitted change, asking to regenerate', () => {
  const dir = mkdtempSync(join(tmpdir(), 'api-check-'));
  const fresh = committed();
  fresh.components.schemas.BookPageDto.properties.subtitle = { type: 'string' };
  const freshPath = join(dir, 'openapi.json');
  writeFileSync(freshPath, JSON.stringify(fresh));
  const r = spawnSync(process.execPath, ['scripts/api-check.mjs', '--fresh', freshPath], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /pnpm run generate:api/);
});

test('api:check fails when the committed client types are stale', () => {
  const dir = mkdtempSync(join(tmpdir(), 'api-check-'));
  const stale = join(dir, 'schema.ts');
  writeFileSync(stale, '// stale\n');
  const r = spawnSync(
    process.execPath,
    ['scripts/api-check.mjs', '--fresh', join(ROOT, 'apps/api/openapi.json'), '--client', stale],
    { cwd: ROOT, encoding: 'utf8' },
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /client.*stale/i);
});
