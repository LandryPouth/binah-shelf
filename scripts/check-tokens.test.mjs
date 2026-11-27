import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  contrastRatio,
  findContrastFailures,
  findDocMismatches,
  findDrift,
  findMotionGaps,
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

test('flags named colours and colour functions in any case', () => {
  const drift = scan({
    'apps/web/app/named.tsx': [
      '<p className="text-[red]" />',
      '<p className="[color:red]" />',
      '<p className="bg-[color:red]" />',
      '<p style={{ color: "red" }} />',
      '<p style={{ background: "white" }} />',
      '<p className="bg-[RGB(1,2,3)]" />',
      '<p className="bg-[color-mix(in_srgb,blue,red)]" />',
    ].join('\n'),
    'apps/web/app/named.css': ['.a { color: rebeccapurple; }', '.b { fill: Black; }'].join('\n'),
  });
  assert.deepEqual(
    drift.map((d) => `${d.line} ${d.rule}`),
    ['1 colour', '2 colour', '3 colour', '4 colour', '5 colour', '6 colour', '7 colour', '1 colour', '2 colour'],
  );
});

test('lets transparent, currentColor, inherit and non-colour arbitrary values through', () => {
  const drift = scan({
    'apps/web/app/keywords.tsx': [
      '<p style={{ color: "transparent", fill: "currentColor" }} />',
      '<p className="bg-[color:transparent] text-[length:12px] text-[inherit]" />',
      '<svg className="stroke-[currentColor]" />',
      '<p style={{ background: "none" }} />',
    ].join('\n'),
  });
  assert.deepEqual(drift, []);
});

test('flags font shorthands, text shadows and drop shadows', () => {
  const drift = scan({
    'apps/web/app/fonts.tsx': [
      '<p style={{ font: "12px Arial" }} />',
      '<p style={{ textShadow: "0 1px 2px" }} />',
      '<p style={{ filter: "drop-shadow(0 1px 2px)" }} />',
    ].join('\n'),
    'apps/web/app/fonts.css': ['.a { font: 12px Arial; }', '.b { text-shadow: 0 1px 1px; }'].join('\n'),
  });
  assert.deepEqual(
    drift.map((d) => `${d.file.split('/').pop()}:${d.line} ${d.rule}`),
    ['fonts.tsx:1 font', 'fonts.tsx:2 shadow', 'fonts.tsx:3 shadow', 'fonts.css:1 font', 'fonts.css:2 shadow'],
  );
});

test('does not mistake hex-looking anchors and links for colours', () => {
  const drift = scan({
    'apps/web/app/anchors.tsx': [
      '<a href="#add">add</a>',
      '<a href="#cafe">x</a>',
      '<Link to="#face" />',
      '<a href={"#decade"} />',
    ].join('\n'),
  });
  assert.deepEqual(drift, []);
  assert.equal(scan({ 'apps/web/app/c.tsx': "const s = { color: '#cafe' };" }).length, 1);
});

test('refuses a token with an alpha channel in a contrast pair', () => {
  const failures = findContrastFailures([['ink', 'paper']], { ink: '#11151B80', paper: '#F7F8FA' });
  assert.equal(failures.length, 1);
  assert.match(failures[0].reason, /alpha/);
});

test('guards the shadcn rename: muted and accent are Binah tokens, not hover backgrounds', () => {
  const drift = scan({
    'packages/ui/src/components/menu.tsx': [
      '<div className="hover:bg-muted" />',
      '<div className="bg-muted/50" />',
      '<div className="focus:bg-accent focus:text-accent-foreground" />',
      '<div className="data-[highlighted]:bg-accent" />',
    ].join('\n'),
  });
  assert.deepEqual(
    drift.map((d) => `${d.line} ${d.rule}`),
    ['1 shadcn-rename', '2 shadcn-rename', '3 shadcn-rename', '4 shadcn-rename'],
  );
  assert.match(drift[0].text + drift[0].hint, /bg-mist/);
});

test('allows the action colour as a plain background and the renamed classes', () => {
  const drift = scan({
    'packages/ui/src/components/button.tsx': [
      '<button className="bg-accent text-surface hover:bg-accent-strong" />',
      '<div className="hover:bg-mist focus:bg-accent-soft focus:text-accent-strong text-muted" />',
    ].join('\n'),
  });
  assert.deepEqual(drift, []);
});

test('allows color-mix of token variables', () => {
  assert.deepEqual(scan({ 'packages/ui/src/components/b.tsx': '"hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]"' }), []);
});

test('every motion token is switched off under prefers-reduced-motion', () => {
  const css = readFileSync(new URL('../packages/ui/src/styles/tokens.css', import.meta.url), 'utf8');
  assert.deepEqual(findMotionGaps(css), []);
});

test('names a motion token the reduced-motion block forgets', () => {
  const css = [
    '@theme { --animate-bs-fade: bs-fade .2s; --animate-bs-signet: bs-signet .22s; }',
    '@media (prefers-reduced-motion: reduce) {',
    '  .animate-bs-fade {',
    '    animation: none;',
    '  }',
    '}',
  ].join('\n');
  assert.deepEqual(findMotionGaps(css), ['bs-signet']);
});

test('a reduced-motion rule on every animate-bs class covers all motion tokens', () => {
  const css = [
    '@theme { --animate-bs-fade: bs-fade .2s; --animate-bs-signet: bs-signet .22s; }',
    '@media (prefers-reduced-motion: reduce) {',
    '  [class*="animate-bs-"] {',
    '    animation: none !important;',
    '  }',
    '}',
  ].join('\n');
  assert.deepEqual(findMotionGaps(css), []);
});

test('flags raw radii, the css-variable utility form and the boxShadow shorthand (review 01-03)', () => {
  const drift = scan({
    'packages/ui/src/components/r.tsx': [
      '<div className="rounded-[18px]" />',
      '<div className="rounded-l-[2px] rounded-r-[5px]" />',
      '<div style={{ borderRadius: 4 }} />',
      '<div className="shadow-(--x)" />',
      '<div className="bg-(--x)" />',
      '<div className="font-(family-name:--x)" />',
      '<div className="rounded-(--radius-dialog)" />',
      'const s = { boxShadow };',
      'const t = { ...base, boxShadow, color };',
    ].join('\n'),
    'apps/web/app/r.css': '.a { border-radius: 18px; }',
  });
  assert.deepEqual(
    drift.map((d) => `${d.file}:${d.line} ${d.rule}`),
    [
      'packages/ui/src/components/r.tsx:1 radius',
      'packages/ui/src/components/r.tsx:2 radius',
      'packages/ui/src/components/r.tsx:3 radius',
      'packages/ui/src/components/r.tsx:4 css-variable',
      'packages/ui/src/components/r.tsx:5 css-variable',
      'packages/ui/src/components/r.tsx:6 css-variable',
      'packages/ui/src/components/r.tsx:7 css-variable',
      'packages/ui/src/components/r.tsx:8 shadow',
      'packages/ui/src/components/r.tsx:9 shadow',
      'apps/web/app/r.css:1 radius',
    ],
  );
});

test('lets radius tokens, token-derived radii and Radix sizing variables through', () => {
  const drift = scan({
    'packages/ui/src/components/ok.tsx': [
      '<div className="rounded-tile desktop:rounded-dialog rounded-l-cover-spine rounded-r-cover rounded-check" />',
      '<div className="rounded-[inherit] rounded-[min(var(--radius-md),10px)] rounded-full" />',
      '<div className="origin-(--radix-popover-content-transform-origin) max-h-(--radix-select-content-available-height)" />',
      '<div className="min-w-(--radix-select-trigger-width) gap-[--spacing(var(--gap))]" />',
    ].join('\n'),
  });
  assert.deepEqual(drift, []);
});

test('closes the remaining token escapes (review 01-03, round 2)', () => {
  const lines = [
    '<div className="bg-[var(--x)]" />',
    '<div className="divide-(--x)" />',
    '<div className="ring-offset-(--x)" />',
    '<div className="inset-ring-(--x)" />',
    '<div className="text-shadow-(--x)" />',
    '<div className="!bg-(--x)" />',
    '<div className="rounded-[.5rem]" />',
    '<div style={{ borderRadius: ".5rem" }} />',
    '<div className="rounded-[var(--r)]" />',
    '<div className="hover:shadow-[color:var(--x)]" />',
  ];
  const drift = scan({ 'packages/ui/src/components/e.tsx': lines.join('\n') });
  assert.deepEqual(
    [...new Set(drift.map((d) => d.line))],
    lines.map((_, i) => i + 1),
  );
});

test('keeps token-derived arbitrary values and Radix variables in brackets', () => {
  const drift = scan({
    'packages/ui/src/components/ok2.tsx': [
      '<div className="w-[var(--radix-popover-trigger-width)] max-h-[var(--radix-select-content-available-height)]" />',
      '<div className="bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] rounded-[min(var(--radius-md),10px)]" />',
      '<div className="h-[var(--x)] rounded-[var(--radius-tile)] bg-[var(--color-paper)]" />',
    ].join('\n'),
  });
  assert.deepEqual(drift, []);
});
