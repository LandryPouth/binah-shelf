#!/usr/bin/env node
// pnpm run api:check — the API contract gate.
//
// 1. Builds the API and exports a fresh OpenAPI document (or takes `--fresh <file>`).
// 2. Fails, naming each change, when the fresh document breaks clients of the
//    committed `apps/api/openapi.json`.
// 3. Fails when the fresh document differs at all from the committed one, or when
//    the committed client types (`packages/openapi-client/src/schema.ts`, or
//    `--client <file>`) are not what the committed document generates.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { findBreakingChanges } from './openapi-breaking.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const COMMITTED_SPEC = join(ROOT, 'apps/api/openapi.json');
const COMMITTED_CLIENT = join(ROOT, 'packages/openapi-client/src/schema.ts');
const TYPEGEN = join(ROOT, 'tools/openapi-typegen/generate.mjs');
const REGENERATE = 'run `pnpm run generate:api` and commit apps/api/openapi.json and packages/openapi-client/src/schema.ts';

const { values } = parseArgs({ options: { fresh: { type: 'string' }, client: { type: 'string' } } });
const work = mkdtempSync(join(tmpdir(), 'api-check-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

function run(command, args, options = {}) {
  const r = spawnSync(command, args, { cwd: ROOT, encoding: 'utf8', ...options });
  if (r.status !== 0) {
    process.stderr.write(r.stdout + r.stderr);
    throw new Error(`api:check: \`${command} ${args.join(' ')}\` failed`);
  }
  return r;
}

function freshSpecPath() {
  if (values.fresh) return values.fresh;
  const out = join(work, 'openapi.json');
  run('pnpm', ['--filter', '@binah/api', 'run', 'build']);
  // The export builds the Nest app without querying the database or signing a token: it only needs a URL to
  // construct the client and a secret the identity module accepts at startup (CI has no apps/api/.env).
  const env = {
    ...process.env,
    OPENAPI_OUT: out,
    DATABASE_URL: process.env.DATABASE_URL || 'postgresql://openapi@127.0.0.1:1/none',
    JWT_SECRET: process.env.JWT_SECRET || 'openapi-export-only-never-signs-a-token',
    // Outside development the API also wants these at startup (story 02-04); the export never sends an email.
    FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:3000',
    RESEND_API_KEY: process.env.RESEND_API_KEY || 'openapi-export-never-sends',
    EMAIL_FROM: process.env.EMAIL_FROM || 'Binah Shelf <openapi-export@example.com>',
  };
  run(process.execPath, ['dist/openapi/export.js'], { cwd: join(ROOT, 'apps/api'), env });
  return out;
}

const failures = [];
const committed = JSON.parse(readFileSync(COMMITTED_SPEC, 'utf8'));
const fresh = JSON.parse(readFileSync(freshSpecPath(), 'utf8'));

const breaking = findBreakingChanges(committed, fresh);
if (breaking.length) {
  failures.push(
    `Breaking API change(s) against the committed apps/api/openapi.json:\n${breaking.map((c) => `  - ${c}`).join('\n')}\n` +
      `If the break is intended (the web app is updated in the same change), ${REGENERATE}, and record it in the story's Decisions.`,
  );
} else if (!isDeepStrictEqual(committed, fresh)) {
  failures.push(
    `apps/api/openapi.json is stale: the API changed in a way this check does not classify as breaking.\n` +
      `The check is not exhaustive (see scripts/openapi-breaking.mjs): review \`git diff apps/api/openapi.json\` after regenerating, then ${REGENERATE}.`,
  );
}

const clientPath = values.client ?? COMMITTED_CLIENT;
const expectedClient = join(work, 'schema.ts');
run(process.execPath, [TYPEGEN, COMMITTED_SPEC, expectedClient]);
if (!existsSync(clientPath) || readFileSync(clientPath, 'utf8') !== readFileSync(expectedClient, 'utf8')) {
  failures.push(`The committed client types are stale (${clientPath} differs from what apps/api/openapi.json generates): ${REGENERATE}.`);
}

if (failures.length) {
  console.error(`api:check failed\n\n${failures.join('\n\n')}`);
  process.exit(1);
}
console.log('api:check: no breaking change, openapi.json and client types up to date');
