import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  contrastRatio,
  findContrastFailures,
  findDocMismatches,
  findDrift,
  inScope,
  parsePairs,
  parseTokens,
} from './check-tokens.mjs';

const scan = (files) => findDrift(Object.keys(files), (f) => files[f]);

test('flags hex in className and style, naming file and line', () => {
  const drift = scan({
    'apps/web/app/x.tsx': [
      'export function X() {',
      '  return <p className="text-[#123456]">a</p>;',
      '}',
      "const s = { color: '#123456' };",
    ].join('\n'),
  });
  assert.deepEqual(
    drift.map((d) => `${d.file}:${d.line} ${d.rule}`),
    ['apps/web/app/x.tsx:2 colour', 'apps/web/app/x.tsx:4 colour'],
  );
});

test('flags colour functions, font families and shadows in components and CSS', () => {
  const drift = scan({
    'packages/ui/src/components/a.tsx': [
      '<div style={{ background: "rgb(1 2 3)" }} />',
      '<div style={{ fontFamily: "Georgia" }} />',
      '<div className="shadow-[0_1px_2px_black]" />',
      '<div className="font-[Georgia]" />',
      '<div className="bg-[oklch(0.5_0.1_200)]" />',
    ].join('\n'),
    'apps/web/app/page.css': ['.a { color: #fff; }', '.b { box-shadow: 0 0 1px; }', '.c { font-family: serif; }'].join('\n'),
  });
  assert.deepEqual(
    drift.map((d) => `${d.file}:${d.line} ${d.rule}`),
    [
      'packages/ui/src/components/a.tsx:1 colour',
      'packages/ui/src/components/a.tsx:2 font',
      'packages/ui/src/components/a.tsx:3 shadow',
      'packages/ui/src/components/a.tsx:4 font',
      'packages/ui/src/components/a.tsx:5 colour',
      'apps/web/app/page.css:1 colour',
      'apps/web/app/page.css:2 shadow',
      'apps/web/app/page.css:3 font',
    ],
  );
});

test('lets token classes, CSS variables and anchors through', () => {
  const drift = scan({
    'apps/web/app/ok.tsx': [
      '<h1 className="font-serif text-ink bg-paper border-line shadow-none" />',
      '<p style={{ color: "var(--color-muted)" }} />',
      '<a href="#content">skip</a>',
      '<div className="bg-[var(--color-accent)]" />',
    ].join('\n'),
  });
  assert.deepEqual(drift, []);
});

test('scans app code and ui components, not tokens.css, assets or tests', () => {
  assert.equal(inScope('apps/web/app/page.tsx'), true);
  assert.equal(inScope('apps/web/app/globals.css'), true);
  assert.equal(inScope('packages/ui/src/components/logo.tsx'), true);
  assert.equal(inScope('packages/ui/src/styles/tokens.css'), false);
  assert.equal(inScope('packages/ui/src/styles/globals.css'), false);
  assert.equal(inScope('apps/web/app/icon.svg'), false);
  assert.equal(inScope('apps/web/__tests__/book-page.test.tsx'), false);
  assert.equal(inScope('packages/ui/src/components/logo.test.tsx'), false);
  assert.equal(inScope('apps/api/src/main.ts'), false);
});

test('computes the WCAG contrast ratio', () => {
  assert.equal(contrastRatio('#000000', '#FFFFFF').toFixed(2), '21.00');
  assert.equal(contrastRatio('#FFFFFF', '#FFFFFF').toFixed(2), '1.00');
});

test('fails a pair under 4.5:1, naming the pair', () => {
  const tokens = { ink: '#11151B', paper: '#F7F8FA', muted: '#B7BFCA' };
  const failures = findContrastFailures([['ink', 'paper'], ['muted', 'paper']], tokens);
  assert.deepEqual(failures.map((f) => f.pair), ['muted/paper']);
});

test('fails a pair naming an unknown token', () => {
  const failures = findContrastFailures([['ghost', 'paper']], { paper: '#F7F8FA' });
  assert.deepEqual(failures.map((f) => f.pair), ['ghost/paper']);
});

test('token pairs meet AA', () => {
  const tokens = parseTokens(readFileSync('packages/ui/src/styles/tokens.css', 'utf8'));
  const pairs = parsePairs(readFileSync('docs/design/tokens.md', 'utf8'));
  for (const required of ['ink/paper', 'muted/paper', 'surface/accent']) {
    assert.ok(pairs.some(([t, b]) => `${t}/${b}` === required), `tokens.md lists ${required}`);
  }
  assert.deepEqual(findContrastFailures(pairs, tokens), []);
});

test('tokens.css carries the values of tokens.md', () => {
  const tokens = parseTokens(readFileSync('packages/ui/src/styles/tokens.css', 'utf8'));
  assert.deepEqual(findDocMismatches(readFileSync('docs/design/tokens.md', 'utf8'), tokens), []);
});

test('reports a token whose value differs from tokens.md', () => {
  const md = '| `paper` | `#F7F8FA` | fond |\n| `ok` / `ok-soft` | `#2C6A3E` / `#E1EEDD` | statut |';
  assert.deepEqual(findDocMismatches(md, { paper: '#FFFFFF', ok: '#2C6A3E', 'ok-soft': '#E1EEDD' }), [
    'paper: tokens.md #F7F8FA, tokens.css #FFFFFF',
  ]);
});
