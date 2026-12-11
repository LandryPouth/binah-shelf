import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findNative, inScope, inScrollScope, PRIMITIVES, SCROLL_AREA } from './check-native-elements.mjs';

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
  // Plain TypeScript and JavaScript too (review P2-5): a dialog box or a class string lives there as well.
  assert.equal(inScope('apps/web/lib/a.ts'), true);
  assert.equal(inScope('apps/web/postcss.config.mjs'), true);
  assert.equal(inScope('apps/web/lib/a.test.ts'), false);
  assert.equal(inScope('apps/web/next-env.d.ts'), false);
  for (const primitive of PRIMITIVES) assert.equal(inScope(primitive), false);
  assert.ok(PRIMITIVES.has('packages/ui/src/components/button.tsx'));
});

test('flags the input types shadcn draws itself, and a type the check cannot read (review P2-4)', () => {
  const files = {
    'apps/web/app/types.tsx': [
      '<input type="checkbox" />;',
      '<Input type="radio" />;',
      '<Input type="range" />;',
      '<Input type={"number"} />;',
      '<Input type={kind} />;',
      '<Input type={open ? "text" : "date"} />;',
      '<Input type={shown ? "text" : "password"} />;',
      '<Input {...{ type: "checkbox" }} />;',
    ].join('\n'),
  };
  const found = findNative(Object.keys(files), (f) => files[f]);
  assert.deepEqual(
    found.map((d) => `${d.line} ${d.rule}`),
    ['1 <input>', '1 type="checkbox"', '2 type="radio"', '3 type="range"', '4 type="number"', '5 type={…}', '6 type="date"', '8 type="checkbox"'],
  );
  const hint = (rule) => found.find((d) => d.rule === rule).hint;
  assert.match(hint('type="checkbox"'), /Checkbox/);
  assert.match(hint('type="radio"'), /RadioGroup/);
  assert.match(hint('type="range"'), /Slider/);
  assert.match(hint('type="number"'), /inputMode/);
});

test('scans .ts and .js files: dialog boxes and overflow class strings (review P2-5)', () => {
  const files = {
    'apps/web/lib/a.ts': ['const n = <number>x;', 'export const strip = "flex overflow-x-auto";', 'confirm("Sûr ?");'].join('\n'),
    'apps/web/lib/b.js': ['alert("x");', 'export const area = "overflow-y-scroll";'].join('\n'),
  };
  assert.deepEqual(scan(files), [
    'apps/web/lib/a.ts:2 overflow scroll',
    'apps/web/lib/a.ts:3 confirm()',
    'apps/web/lib/b.js:1 alert()',
    'apps/web/lib/b.js:2 overflow scroll',
  ]);
});

test('createElement of a native control, and its title, are flagged (review P3-6)', () => {
  const files = {
    'apps/web/app/c.tsx': [
      'import React, { createElement } from "react";',
      'React.createElement("button", { type: "button" });',
      'createElement("input", { type: "range" });',
      'createElement("span", { title: "Aide" });',
      'createElement("div", { className: "p-2" });',
    ].join('\n'),
  };
  assert.deepEqual(scan(files), [
    'apps/web/app/c.tsx:2 <button>',
    'apps/web/app/c.tsx:3 <input>',
    'apps/web/app/c.tsx:3 type="range"',
    'apps/web/app/c.tsx:4 title on <span>',
  ]);
});

test('a title through a spread, on Link or Image, on a primitive imported under another name; never on an iframe (review P3-6)', () => {
  const files = {
    'apps/web/app/t.tsx': [
      'import Link from "next/link";',
      'import NextImage from "next/image";',
      'import { Button as Action } from "@binah/ui/components/button";',
      '<span {...{ title: "Aide" }}>?</span>;',
      '<Link href="/" title="Accueil">x</Link>;',
      '<NextImage src="/a.png" alt="" title="Photo" />;',
      '<Action title="Aide">?</Action>;',
      '<iframe src="/map" title="Carte" />;',
      '<EmptyState title="Rien" />;',
    ].join('\n'),
  };
  assert.deepEqual(scan(files), [
    'apps/web/app/t.tsx:4 title on <span>',
    'apps/web/app/t.tsx:5 title on <Link>',
    'apps/web/app/t.tsx:6 title on <NextImage>',
    'apps/web/app/t.tsx:7 title on <Action>',
  ]);
});

test('overflow scroll however it is written: style, important, arbitrary, template, join (review P3-6)', () => {
  const files = {
    'apps/web/app/o.tsx': [
      '<div style={{ overflowY: "auto" }} />;',
      '<div style={{ overflow: "scroll" }} />;',
      '<div className="!overflow-auto" />;',
      '<div className="[overflow:auto]" />;',
      '<div className={`h-40 overflow-${axis}-auto`} />;',
      '<div className={`overflow-${open ? "y-auto" : "hidden"}`} />;',
      'const c = "flex overflow-" + "x-scroll";',
      '<div className={`overflow-${mode}`} />;',
      '<div className="overflow-auto!" />;',
      '<div style={{ overflow: "hidden" }} className={`overflow-${open ? "visible" : "hidden"}`} />;',
    ].join('\n'),
  };
  assert.deepEqual(scan(files), [
    'apps/web/app/o.tsx:1 overflow scroll',
    'apps/web/app/o.tsx:2 overflow scroll',
    'apps/web/app/o.tsx:3 overflow scroll',
    'apps/web/app/o.tsx:4 overflow scroll',
    'apps/web/app/o.tsx:5 overflow scroll',
    'apps/web/app/o.tsx:6 overflow scroll',
    'apps/web/app/o.tsx:7 overflow scroll',
    'apps/web/app/o.tsx:8 overflow scroll',
    'apps/web/app/o.tsx:9 overflow scroll',
  ]);
});

test('dialog boxes on globalThis, window or self; a local name only exempts the calls it is bound for (review P3-6)', () => {
  const files = {
    'apps/web/app/d.tsx': [
      'globalThis.alert("x");',
      'window["confirm"]("x");',
      'self.prompt("x");',
      'function ask() {',
      '  const confirm = () => true;',
      '  return confirm();',
      '}',
      'function other() {',
      '  return confirm("Sûr ?");',
      '}',
      'function withParam(alert) {',
      '  alert("x");',
      '}',
      'function shadow(window) {',
      '  window.alert("x");',
      '}',
    ].join('\n'),
  };
  assert.deepEqual(scan(files), [
    'apps/web/app/d.tsx:1 alert()',
    'apps/web/app/d.tsx:2 confirm()',
    'apps/web/app/d.tsx:3 prompt()',
    'apps/web/app/d.tsx:9 confirm()',
  ]);
});

test('a native scroll fails in the shadcn primitives too, but not in ScrollArea itself (story 01-07)', () => {
  const files = {
    'packages/ui/src/components/select.tsx': ['<SelectPrimitive.Content', '  className="max-h-40 overflow-x-hidden overflow-y-auto" />;', '<button>ok</button>;'].join('\n'),
    'packages/ui/src/components/dialog.tsx': '<div className="max-h-[90vh] overflow-auto" />;',
    'packages/ui/src/components/drawer.tsx': '<div style={{ overflowY: "scroll" }} />;',
    [SCROLL_AREA]: '<div className="overflow-y-auto" />;',
  };
  // The primitive's own <button> is allowed: only the scroll rule applies there.
  assert.deepEqual(scan(files), [
    'packages/ui/src/components/select.tsx:2 overflow scroll',
    'packages/ui/src/components/dialog.tsx:1 overflow scroll',
    'packages/ui/src/components/drawer.tsx:1 overflow scroll',
  ]);
  assert.equal(inScrollScope(SCROLL_AREA), false);
  for (const primitive of PRIMITIVES) if (primitive !== SCROLL_AREA) assert.equal(inScrollScope(primitive), true);
  assert.equal(inScrollScope('packages/ui/src/components/select.test.tsx'), false);
});

test('a stylesheet fails on overflow auto or scroll, not on hidden, clip or a comment (story 01-07)', () => {
  const files = {
    'packages/ui/src/styles/globals.css': [
      '.a { overflow: hidden; }',
      '.b { overflow-y: auto; }',
      '/* overflow: scroll is banned */',
      '.c {',
      '  overflow-x:scroll;',
      '  overflow: clip;',
      '}',
    ].join('\n'),
    'apps/web/app/x.css': '.d{color:red;overflow:auto}',
    'apps/api/src/x.css': '.e { overflow: auto; }',
  };
  assert.deepEqual(scan(files), ['packages/ui/src/styles/globals.css:2 overflow scroll', 'packages/ui/src/styles/globals.css:5 overflow scroll', 'apps/web/app/x.css:1 overflow scroll']);
});

test('a stylesheet fails on @apply, two values, any case, a split declaration and the logical axes (story 01-07, review P2)', () => {
  const files = {
    'apps/web/app/y.css': [
      '.a { @apply flex overflow-y-auto; }',
      '.b { overflow: hidden auto; }',
      '.c { overflow-y: AUTO; }',
      '.d { overflow-x:',
      '  scroll; }',
      '.e { overflow-block: auto; }',
      '.f { overflow-inline: scroll; }',
      '.g { @apply overflow-hidden; overflow: hidden clip; }',
      '.h { @apply !overflow-x-scroll; }',
    ].join('\n'),
  };
  assert.deepEqual(scan(files), [
    'apps/web/app/y.css:1 overflow scroll',
    'apps/web/app/y.css:2 overflow scroll',
    'apps/web/app/y.css:3 overflow scroll',
    'apps/web/app/y.css:4 overflow scroll',
    'apps/web/app/y.css:6 overflow scroll',
    'apps/web/app/y.css:7 overflow scroll',
    'apps/web/app/y.css:9 overflow scroll',
  ]);
});

test('an inline style fails on a two-value, upper-case or logical overflow that scrolls (story 01-07, review P2)', () => {
  const files = {
    'apps/web/app/i.tsx': [
      '<div style={{ overflow: "hidden auto" }} />;',
      '<div style={{ overflowY: "AUTO" }} />;',
      '<div style={{ overflowBlock: "scroll" }} />;',
      '<div style={{ overflowInline: "auto" }} />;',
      '<div style={{ overflow: "hidden clip" }} />;',
    ].join('\n'),
  };
  assert.deepEqual(scan(files), [
    'apps/web/app/i.tsx:1 overflow scroll',
    'apps/web/app/i.tsx:2 overflow scroll',
    'apps/web/app/i.tsx:3 overflow scroll',
    'apps/web/app/i.tsx:4 overflow scroll',
  ]);
});
