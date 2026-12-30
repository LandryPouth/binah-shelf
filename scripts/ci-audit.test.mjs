import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

/**
 * Story 13-02: the dependency audit warns and never reds a pull request. A job-level
 * `continue-on-error` still shows a failed check: the step itself tolerates the finding.
 */
const { audit } = parse(readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')).jobs;
const step = audit.steps.find((candidate) => candidate.run?.includes('pnpm audit'));

/** The step's script as GitHub runs it (`bash -e`), `pnpm audit` answering `exit` (1: it found something). */
function runStep(exit) {
  const bin = mkdtempSync(join(tmpdir(), 'audit-'));
  writeFileSync(join(bin, 'pnpm'), `#!/bin/sh\necho "pnpm $*"\nexit ${exit}\n`);
  chmodSync(join(bin, 'pnpm'), 0o755);
  return spawnSync('bash', ['-e', '-c', step.run], { env: { PATH: `${bin}:${process.env.PATH}` }, encoding: 'utf8' });
}

test('an advisory is a warning on a green check, never a failed one', () => {
  assert.equal(audit['continue-on-error'], undefined, 'a tolerance on the job still shows a red check');
  const found = runStep(1);
  assert.equal(found.status, 0);
  assert.match(found.stdout, /pnpm audit --prod --audit-level high/);
  assert.match(found.stdout, /^::warning /m);
});

test('a clean audit says nothing', () => {
  const clean = runStep(0);
  assert.equal(clean.status, 0);
  assert.doesNotMatch(clean.stdout, /::warning/);
});
