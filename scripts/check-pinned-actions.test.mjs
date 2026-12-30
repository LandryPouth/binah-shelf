import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { unpinnedActions, unpinnedInRepository } from './check-pinned-actions.mjs';

const SHA = '3d3c42e5aac5ba805825da76410c181273ba90b1';

test('flags an action used by tag, asking for its full commit SHA', () => {
  const workflow = 'jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v4\n';
  assert.deepEqual(unpinnedActions('.github/workflows/ci.yml', workflow), [
    '.github/workflows/ci.yml:4 actions/checkout@v4 — pin it to a full 40-character commit SHA (uses: actions/checkout@<sha> # v4)',
  ]);
});

test('flags a branch, a short SHA, a quoted tag and a reusable workflow by tag', () => {
  const workflow = [
    'jobs:',
    '  a:',
    '    steps:',
    '      - uses: pnpm/action-setup@main',
    '      - uses: actions/setup-node@8fccf15',
    "      - uses: 'actions/cache@v6'",
    '  b:',
    '    uses: org/repo/.github/workflows/build.yml@v1',
  ].join('\n');
  assert.equal(unpinnedActions('w.yml', workflow).length, 4);
});

test('flags every way YAML writes a step: flow mapping, quoted key, space before the colon, value on the next line, alias', () => {
  const workflow = [
    'jobs:',
    '  a:',
    '    steps:',
    '      - { name: x, uses: actions/checkout@v4 }',
    '      - "uses": actions/cache@v6',
    '      - uses : actions/setup-node@v7',
    '      - uses:',
    '          actions/upload-artifact@v7',
    '      - name: &tagged actions/labeler@v5',
    '      - uses: *tagged',
  ].join('\n');
  assert.deepEqual(
    unpinnedActions('w.yml', workflow).map((line) => line.split(' — ')[0]),
    ['w.yml:4 actions/checkout@v4', 'w.yml:5 actions/cache@v6', 'w.yml:6 actions/setup-node@v7', 'w.yml:8 actions/upload-artifact@v7', 'w.yml:10 actions/labeler@v5'],
  );
});

test('flags a step whose `uses` key is an alias of an earlier one', () => {
  const workflow = ['jobs:', '  a:', '    steps:', `      - &k uses: actions/checkout@${SHA}`, '      - *k : actions/cache@v6'].join('\n');
  assert.deepEqual(
    unpinnedActions('w.yml', workflow).map((line) => line.split(' — ')[0]),
    ['w.yml:5 actions/cache@v6'],
  );
});

test('a workflow that is not valid YAML is refused, never read as clean', () => {
  assert.throws(() => unpinnedActions('w.yml', 'jobs: [\n  - uses: a/b@v1'), /w\.yml/);
});

test('reads the composite actions too: under .github, and wherever a step names a local one', () => {
  const root = mkdtempSync(join(tmpdir(), 'pinned-'));
  const write = (file, text) => {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  write('.github/workflows/ci.yml', 'jobs:\n  a:\n    steps:\n      - uses: ./tools/setup\n');
  write('.github/actions/unused/action.yaml', 'runs:\n  using: composite\n  steps:\n    - uses: actions/cache@v6\n');
  write('tools/setup/action.yml', 'runs:\n  using: composite\n  steps:\n    - uses: actions/checkout@v4\n');
  assert.deepEqual(
    unpinnedInRepository(root).map((line) => line.split(' — ')[0]).sort(),
    ['.github/actions/unused/action.yaml:4 actions/cache@v6', 'tools/setup/action.yml:4 actions/checkout@v4'],
  );
});

test('accepts a full SHA with its version comment, a local action and a docker image by digest', () => {
  const workflow = [
    'steps:',
    `      - uses: actions/checkout@${SHA} # v7.0.1`,
    `      - uses: "actions/checkout@${SHA}"`,
    '      - uses: ./.github/actions/setup',
    '      - uses: docker://alpine@sha256:' + 'a'.repeat(64),
    '      # - uses: actions/checkout@v4 (a comment is not a step)',
  ].join('\n');
  assert.deepEqual(unpinnedActions('w.yml', workflow), []);
});

test('flags a docker image by tag', () => {
  assert.equal(unpinnedActions('w.yml', 'steps:\n  - uses: docker://alpine:3.20').length, 1);
});

test("every workflow of this repository pins its actions (story 13-02)", () => {
  assert.deepEqual(unpinnedInRepository(fileURLToPath(new URL('../', import.meta.url))), []);
});
