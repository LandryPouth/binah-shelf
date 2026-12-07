#!/usr/bin/env node
/**
 * Native-element check (`pnpm run lint`): every component of the app is a shadcn one
 * (owner's decision, 06/12/2026: « tous les composants utilisés dans l'app doivent être
 * de shadcn, pas natifs »).
 *
 * In `apps/web` and `packages/ui/src` (tests excluded), each source file is parsed
 * (Babel, TypeScript + JSX) and fails on:
 *
 * - a native control shadcn covers: `<button>`, `<input>`, `<select>`, `<textarea>`,
 *   `<label>`, `<fieldset>`/`<legend>`, `<table>` and its parts, `<progress>`, `<hr>`,
 *   `<dialog>`, `<details>`/`<summary>`, `<datalist>`/`<option>`/`<optgroup>`;
 * - a native tooltip: a `title` attribute on a lowercase (DOM) element, or on a shadcn
 *   component that passes it to its DOM element (`Button`, `Input`…);
 * - a native picker: `type="date|time|datetime-local|month|week|color"` on an input;
 * - a native dialog box: `alert()`, `confirm()`, `prompt()` (bare or on `window`), unless
 *   the file declares a function or variable of that name;
 * - a native scroll: an `overflow-auto|scroll` (`-x-`/`-y-` too) class — a scrolling area
 *   is a `ScrollArea`.
 *
 * Structural and semantic elements (`section`, `nav`, `ul`, `form`, `output`, `a`, `img`…)
 * stay native: shadcn has no component for them. The shadcn primitives of
 * `packages/ui/src/components` (`PRIMITIVES`) wrap the native elements on purpose and are
 * not checked.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';

const SCOPES = ['apps/web/', 'packages/ui/src/'];
const SOURCE = /\.(tsx|jsx)$/;
const IGNORED = /(^|\/)(__tests__|node_modules|\.next)\/|\.(test|spec)\.[jt]sx?$/;

/** Files `shadcn add` wrote: they are where the native elements live. */
export const PRIMITIVES = new Set(
  [
    'alert-dialog',
    'badge',
    'button',
    'checkbox',
    'dialog',
    'drawer',
    'field',
    'input',
    'input-group',
    'input-otp',
    'label',
    'popover',
    'scroll-area',
    'select',
    'separator',
    'skeleton',
    'slider',
    'sonner',
    'switch',
    'table',
    'tabs',
    'textarea',
    'toggle',
    'toggle-group',
    'tooltip',
  ].map((name) => `packages/ui/src/components/${name}.tsx`),
);

const TABLE = 'Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableCaption';
const BANNED = {
  button: 'Button',
  input: 'Input, InputGroupInput or InputOTP',
  select: 'Select',
  textarea: 'Textarea',
  label: 'Label or FieldLabel',
  fieldset: 'FieldSet',
  legend: 'FieldLegend',
  table: TABLE,
  thead: TABLE,
  tbody: TABLE,
  tfoot: TABLE,
  tr: TABLE,
  th: TABLE,
  td: TABLE,
  caption: TABLE,
  progress: 'Progress',
  hr: 'Separator',
  dialog: 'Overlay, Dialog or AlertOverlay',
  details: 'Collapsible or Accordion',
  summary: 'Collapsible or Accordion',
  datalist: 'Select or Combobox',
  option: 'Select or Combobox',
  optgroup: 'Select or Combobox',
};
// shadcn components that spread their props on one DOM element: a `title` there is the browser's tooltip.
const DOM_COMPONENTS = new Set(['Button', 'Input', 'Textarea', 'Label', 'Badge', 'Toggle', 'InputGroupInput', 'InputGroupButton', 'InputOTP']);
const PICKERS = new Set(['date', 'time', 'datetime-local', 'month', 'week', 'color']);
const DIALOG_BOXES = new Set(['alert', 'confirm', 'prompt']);
const SCROLL_CLASS = /(?:^|[\s"'`:])overflow(?:-[xy])?-(?:auto|scroll)(?![\w-])/;
const META = new Set(['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments']);

export function inScope(file) {
  if (!SCOPES.some((scope) => file.startsWith(scope))) return false;
  if (!SOURCE.test(file) || IGNORED.test(file)) return false;
  return !PRIMITIVES.has(file);
}

function children(node) {
  const out = [];
  for (const key of Object.keys(node)) {
    if (META.has(key)) continue;
    const value = node[key];
    if (Array.isArray(value)) value.forEach((v) => v && typeof v.type === 'string' && out.push(v));
    else if (value && typeof value.type === 'string') out.push(value);
  }
  return out;
}

function walk(node, visit) {
  visit(node);
  for (const child of children(node)) walk(child, visit);
}

const attrName = (attr) => (attr.type === 'JSXAttribute' ? attr.name.name : null);
const attrString = (attr) => {
  const value = attr.value;
  if (!value) return null;
  if (value.type === 'StringLiteral') return value.value;
  if (value.type === 'JSXExpressionContainer' && value.expression.type === 'StringLiteral') return value.expression.value;
  return null;
};

/** Names the file declares itself (`async function confirm()`): a call to them is not a dialog box. */
function declaredNames(ast) {
  const names = new Set();
  walk(ast.program, (node) => {
    if (node.type === 'FunctionDeclaration' && node.id) names.add(node.id.name);
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') names.add(node.id.name);
  });
  return names;
}

/** Native elements in one file's source: `{ line, rule, hint }`. */
export function findNativeIn(source) {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'], errorRecovery: true });
  const declared = declaredNames(ast);
  const found = [];
  const add = (node, rule, hint) => found.push({ line: node.loc.start.line, rule, hint });
  walk(ast.program, (node) => {
    if (node.type === 'JSXOpeningElement' && node.name.type === 'JSXIdentifier') {
      const tag = node.name.name;
      const dom = /^[a-z]/.test(tag);
      if (dom && BANNED[tag]) add(node, `<${tag}>`, `use ${BANNED[tag]} from @binah/ui`);
      if ((dom || DOM_COMPONENTS.has(tag)) && node.attributes.some((a) => attrName(a) === 'title'))
        add(node, `title on <${tag}>`, 'use Tooltip from @binah/ui');
      const type = node.attributes.find((a) => attrName(a) === 'type');
      if ((tag === 'input' || tag === 'Input') && type && PICKERS.has(attrString(type)))
        add(node, `type="${attrString(type)}"`, 'a native picker: use Calendar/Popover or a shadcn picker');
    }
    if (node.type === 'CallExpression') {
      const callee = node.callee;
      const name =
        callee.type === 'Identifier'
          ? callee.name
          : callee.type === 'MemberExpression' && callee.object.type === 'Identifier' && callee.object.name === 'window'
            ? callee.property.name
            : null;
      const bare = callee.type === 'Identifier';
      if (name && DIALOG_BOXES.has(name) && !(bare && declared.has(name)))
        add(node, `${name}()`, 'use AlertOverlay or a toast from @binah/ui');
    }
    const text = node.type === 'StringLiteral' ? node.value : node.type === 'TemplateElement' ? node.value.raw : null;
    if (text !== null && SCROLL_CLASS.test(` ${text}`)) add(node, 'overflow scroll', 'a scrolling area is a ScrollArea from @binah/ui');
  });
  return found;
}

/** Native elements in the given files: `{ file, line, rule, hint }`. */
export function findNative(files, read) {
  const found = [];
  for (const file of files.filter(inScope)) {
    let source;
    try {
      source = read(file);
    } catch {
      continue; // tracked but deleted in the working tree
    }
    for (const item of findNativeIn(source)) found.push({ file, ...item });
  }
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', ...SCOPES], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
  const found = findNative(files, (f) => readFileSync(f, 'utf8'));
  if (found.length > 0) {
    console.error(
      `lint:native: ${found.length} native element(s) — the app uses shadcn components only\n  ${found
        .map((f) => `${f.file}:${f.line} ${f.rule} — ${f.hint}`)
        .join('\n  ')}`,
    );
    process.exit(1);
  }
}
