import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { exportOpenApi } from './openapi-export.mjs';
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

test('review round 1: narrowed query enum, widened response enum, request body format or optionality changed', () => {
  const withParam = (values) => {
    const d = spec({ A: obj({}) }, { '/v1/a': getOk('A') });
    d.paths['/v1/a'].get.parameters = [{ name: 'sort', in: 'query', required: false, schema: { type: 'string', enum: values } }];
    return d;
  };
  assert.ok(
    findBreakingChanges(withParam(['new', 'used']), withParam(['new'])).some((c) =>
      /GET \/v1\/a: query parameter sort: value "used" no longer accepted/.test(c),
    ),
  );

  const withState = (values) => spec({ A: obj({ state: { type: 'string', enum: values } }) }, { '/v1/a': getOk('A') });
  assert.ok(
    findBreakingChanges(withState(['NEW']), withState(['NEW', 'USED'])).some((c) =>
      /GET \/v1\/a 200: A\.state: new value "USED" clients do not know/.test(c),
    ),
  );

  const before = spec({ B: obj({ a: { type: 'string' } }) }, { '/v1/b': postBody('B') });
  const multipart = structuredClone(before);
  multipart.paths['/v1/b'].post.requestBody.content = { 'multipart/form-data': { schema: { type: 'object' } } };
  assert.ok(findBreakingChanges(before, multipart).some((c) => /POST \/v1\/b: JSON request body no longer accepted/.test(c)));

  const optional = structuredClone(before);
  optional.paths['/v1/b'].post.requestBody.required = false;
  const required = structuredClone(before);
  assert.ok(findBreakingChanges(optional, required).some((c) => /POST \/v1\/b: request body became required/.test(c)));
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

test('api:check leaves no temporary directory behind, passing or failing', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'api-check-tmp-'));
  const env = { ...process.env, TMPDIR: tmp };
  const ok = spawnSync(process.execPath, ['scripts/api-check.mjs', '--fresh', join(ROOT, 'apps/api/openapi.json')], { cwd: ROOT, encoding: 'utf8', env });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const broken = committed();
  delete broken.components.schemas.BookPageDto.properties.title;
  const brokenPath = join(tmpdir(), `api-check-broken-${process.pid}.json`);
  writeFileSync(brokenPath, JSON.stringify(broken));
  const ko = spawnSync(process.execPath, ['scripts/api-check.mjs', '--fresh', brokenPath], { cwd: ROOT, encoding: 'utf8', env });
  assert.equal(ko.status, 1);
  assert.deepEqual(readdirSync(tmp), []);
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

// Round 2 review: cases the differ used to call non-breaking.
const okWith = (schema, extra = {}) => ({
  get: { responses: { 200: { content: { 'application/json': { schema } } }, ...extra } },
});
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });

test('a shared component changed under one of its uses is breaking (seen is keyed by the pair, not the name)', () => {
  const schemas = {
    Money: obj({ amount: { type: 'integer' }, currency: { type: 'string' } }),
    Price: obj({ value: { type: 'integer' } }),
    Pair: obj({ a: ref('Money'), b: ref('Money') }),
  };
  const before = spec(schemas, { '/v1/p': getOk('Pair') });
  const after = structuredClone(before);
  after.components.schemas.Pair.properties.b = ref('Price');
  const changes = findBreakingChanges(before, after);
  assert.ok(changes.some((c) => /amount: removed/.test(c)), changes.join('\n') || 'no change found');
});

test('a ref wrapped in allOf with an annotation element, then pointed elsewhere, is breaking', () => {
  const schemas = { A: obj({ a: { type: 'string' } }), B: obj({ b: { type: 'string' } }) };
  const wrap = (name) => ({ allOf: [ref(name), { description: 'the thing' }] });
  const before = spec(schemas, { '/v1/x': okWith(obj({ thing: wrap('A') })) });
  const after = spec(schemas, { '/v1/x': okWith(obj({ thing: wrap('B') })) });
  const changes = findBreakingChanges(before, after);
  assert.ok(changes.some((c) => /\.a: removed/.test(c)), changes.join('\n') || 'no change found');
});

test('a field removed from an error response is breaking (the web reads error.code)', () => {
  const err = { ApiErrorDto: obj({ code: { type: 'string' }, message: { type: 'string' } }) };
  const errRes = { 404: { content: { 'application/json': { schema: ref('ApiErrorDto') } } } };
  const before = spec(structuredClone(err), { '/v1/x': okWith({ type: 'string' }, errRes) });
  const after = structuredClone(before);
  delete after.components.schemas.ApiErrorDto.properties.code;
  const changes = findBreakingChanges(before, after);
  assert.ok(changes.some((c) => /404/.test(c) && /ApiErrorDto\.code: removed/.test(c)), changes.join('\n') || 'no change found');
});

test('security added to an operation is breaking', () => {
  const before = spec({}, { '/v1/x': okWith({ type: 'string' }) });
  const after = structuredClone(before);
  after.paths['/v1/x'].get.security = [{ bearer: [] }];
  assert.deepEqual(findBreakingChanges(before, after), ['GET /v1/x: now requires security (bearer)']);
});

test('security added globally is breaking for operations that do not opt out', () => {
  const before = spec({}, { '/v1/x': okWith({ type: 'string' }), '/v1/open': okWith({ type: 'string' }) });
  const after = structuredClone(before);
  after.security = [{ bearer: [] }];
  after.paths['/v1/open'].get.security = [];
  assert.deepEqual(findBreakingChanges(before, after), ['GET /v1/x: now requires security (bearer)']);
});

test('the stale message does not claim the change is non-breaking', () => {
  const src = readFileSync(join(ROOT, 'scripts/api-check.mjs'), 'utf8');
  assert.doesNotMatch(src, /without breaking clients/);
});

test('the OpenAPI export boots the app without production secrets, as in CI: no NODE_ENV, no apps/api/.env (story 03-02)', () => {
  const build = spawnSync('pnpm', ['--filter', '@binah/api', 'run', 'build'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stdout + build.stderr);
  const dir = mkdtempSync(join(tmpdir(), 'openapi-export-'));
  const out = join(dir, 'openapi.json');
  // Only what CI's job has: a PATH and the database URL. No NODE_ENV, no WhatsApp, no pepper, no mail key.
  const r = exportOpenApi(out, { PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: 'postgresql://ci@127.0.0.1:1/none' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(JSON.parse(readFileSync(out, 'utf8')).paths['/v1/phone-verifications']);
});
