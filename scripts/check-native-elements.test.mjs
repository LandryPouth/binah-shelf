import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findNative, inScope, PRIMITIVES } from './check-native-elements.mjs';

const scan = (files) => findNative(Object.keys(files), (f) => files[f]).map((d) => `${d.file}:${d.line} ${d.rule}`);

test('flags a native button in apps/web, naming file, line and the shadcn replacement', () => {
  const files = {
    'apps/web/components/x.tsx': ['export function X() {', '  return (', '    <button', '      type="button"', '    >a</button>', '  );', '}'].join('\n'),
  };
  const found = findNative(Object.keys(files), (f) => files[f]);
  assert.deepEqual(
    found.map((d) => `${d.file}:${d.line} ${d.rule}`),
    ['apps/web/components/x.tsx:3 <button>'],
  );
  assert.match(found[0].hint, /Button/);
});

test('flags every native control shadcn covers, in apps/web and packages/ui', () => {
  const files = {
    'apps/web/app/a.tsx': [
      '<input name="q" />;',
      '<select><option>a</option></select>;',
      '<textarea />;',
      '<label htmlFor="q">Q</label>;',
      '<fieldset><legend>L</legend></fieldset>;',
      '<table><tbody><tr><td>1</td></tr></tbody></table>;',
      '<progress value={1} />;',
      '<hr />;',
    ].join('\n'),
    'packages/ui/src/components/tile.tsx': '<><dialog open /><details><summary>s</summary></details></>;',
  };
  assert.deepEqual(scan(files), [
    'apps/web/app/a.tsx:1 <input>',
    'apps/web/app/a.tsx:2 <select>',
    'apps/web/app/a.tsx:2 <option>',
    'apps/web/app/a.tsx:3 <textarea>',
    'apps/web/app/a.tsx:4 <label>',
    'apps/web/app/a.tsx:5 <fieldset>',
    'apps/web/app/a.tsx:5 <legend>',
    'apps/web/app/a.tsx:6 <table>',
    'apps/web/app/a.tsx:6 <tbody>',
    'apps/web/app/a.tsx:6 <tr>',
    'apps/web/app/a.tsx:6 <td>',
    'apps/web/app/a.tsx:7 <progress>',
    'apps/web/app/a.tsx:8 <hr>',
    'packages/ui/src/components/tile.tsx:1 <dialog>',
    'packages/ui/src/components/tile.tsx:1 <details>',
    'packages/ui/src/components/tile.tsx:1 <summary>',
  ]);
});

test('flags a title tooltip, a native picker, a dialog box and a native scroll', () => {
  const files = {
    'apps/web/app/b.tsx': [
      '<span title="Aide">?</span>;',
      '<Input type="date" />;',
      'window.confirm("Sûr ?");',
      'alert("x");',
      '<div className="h-40 overflow-y-auto">x</div>;',
      'const strip = cn("flex desktop:overflow-x-scroll");',
      '<Button title="Aide" variant="ghost">?</Button>;',
    ].join('\n'),
  };
  assert.deepEqual(scan(files), [
    'apps/web/app/b.tsx:1 title on <span>',
    'apps/web/app/b.tsx:2 type="date"',
    'apps/web/app/b.tsx:3 confirm()',
    'apps/web/app/b.tsx:4 alert()',
    'apps/web/app/b.tsx:5 overflow scroll',
    'apps/web/app/b.tsx:6 overflow scroll',
    'apps/web/app/b.tsx:7 title on <Button>',
  ]);
});

test('lets shadcn components, structural elements, a local confirm() and a component title through', () => {
  const files = {
    'apps/web/app/ok.tsx': [
      'import { Button } from "@binah/ui/components/button";',
      'async function confirm() {}',
      'export function Ok() {',
      '  void confirm();',
      '  return (',
      '    <section aria-label="a"><nav><ul><li><a href="/">x</a></li></ul></nav>',
      '      <form><Button type="submit">Go</Button><Input type="search" /></form>',
      '      <EmptyState title="Rien" /><output>1</output><img src="/a.png" alt="" />',
      '      <div className="overflow-hidden overflow-x-clip desktop:overflow-visible" />',
      '    </section>',
      '  );',
      '}',
    ].join('\n'),
  };
  assert.deepEqual(scan(files), []);
});

test('the scope: apps/web and packages/ui/src, tests and the shadcn primitives excepted', () => {
  assert.equal(inScope('apps/web/components/a.tsx'), true);
  assert.equal(inScope('packages/ui/src/components/top-nav.tsx'), true);
  assert.equal(inScope('apps/web/__tests__/a.test.tsx'), false);
  assert.equal(inScope('packages/ui/src/components/top-nav.test.tsx'), false);
  assert.equal(inScope('apps/api/src/main.ts'), false);
  assert.equal(inScope('apps/web/lib/a.ts'), false);
  for (const primitive of PRIMITIVES) assert.equal(inScope(primitive), false);
  assert.ok(PRIMITIVES.has('packages/ui/src/components/button.tsx'));
});
