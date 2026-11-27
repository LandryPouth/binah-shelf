import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findOffenders } from './check-project-name.mjs';

const NAME = ['Bet', 'hl'].join('');

test('flags a file whose content names the reference project', () => {
  const files = { 'apps/web/app/page.tsx': `const x = 1;\n// from ${NAME}\n` };
  assert.deepEqual(findOffenders(Object.keys(files), (f) => files[f]), ['apps/web/app/page.tsx:2']);
});

test('flags a file whose path names the reference project, case-insensitively', () => {
  assert.deepEqual(findOffenders([`scripts/${NAME.toLowerCase()}.mjs`], () => ''), [`scripts/${NAME.toLowerCase()}.mjs (path)`]);
});

test('lets planning documents cite the reference project', () => {
  const files = { 'docs/architecture.md': NAME, 'epics/epic-01/plan.md': NAME };
  assert.deepEqual(findOffenders(Object.keys(files), (f) => files[f]), []);
});

test("ignores the workflow tool's run records", () => {
  const files = { '.coding-flow/runs/2026-11-27-verify.json': `{"cwd":"~/dev/saas/${NAME}"}` };
  assert.deepEqual(findOffenders(Object.keys(files), (f) => files[f]), []);
});
