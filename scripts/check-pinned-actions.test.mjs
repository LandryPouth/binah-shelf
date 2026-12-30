import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unpinnedActions } from './check-pinned-actions.mjs';

const SHA = '3d3c42e5aac5ba805825da76410c181273ba90b1';

test('flags an action used by tag, asking for its full commit SHA', () => {
  const workflow = 'jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v4\n';
  assert.deepEqual(unpinnedActions('.github/workflows/ci.yml', workflow), [
    '.github/workflows/ci.yml:4 actions/checkout@v4 — pin it to a full 40-character commit SHA (uses: actions/checkout@<sha> # v4)',
  ]);
});

test('flags a branch, a short SHA, a quoted tag and a reusable workflow by tag', () => {
  const workflow = [
    '      - uses: pnpm/action-setup@main',
    '      - uses: actions/setup-node@8fccf15',
    "      - uses: 'actions/cache@v6'",
    '    uses: org/repo/.github/workflows/build.yml@v1',
  ].join('\n');
  assert.equal(unpinnedActions('w.yml', workflow).length, 4);
});

test('accepts a full SHA with its version comment, a local action and a docker image by digest', () => {
  const workflow = [
    `      - uses: actions/checkout@${SHA} # v7.0.1`,
    `      - uses: "actions/checkout@${SHA}"`,
    '      - uses: ./.github/actions/setup',
    '      - uses: docker://alpine@sha256:' + 'a'.repeat(64),
    '      # - uses: actions/checkout@v4 (a comment is not a step)',
  ].join('\n');
  assert.deepEqual(unpinnedActions('w.yml', workflow), []);
});

test('flags a docker image by tag', () => {
  assert.equal(unpinnedActions('w.yml', '      - uses: docker://alpine:3.20').length, 1);
});

test("every workflow of this repository pins its actions (story 13-02)", () => {
  const dir = fileURLToPath(new URL('../.github/workflows/', import.meta.url));
  const offenders = readdirSync(dir)
    .filter((file) => /\.ya?ml$/.test(file))
    .flatMap((file) => unpinnedActions(`.github/workflows/${file}`, readFileSync(join(dir, file), 'utf8')));
  assert.deepEqual(offenders, []);
});
