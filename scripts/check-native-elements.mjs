#!/usr/bin/env node
/**
 * Native-element check (`pnpm run lint`): every component of the app is a shadcn one
 * (owner's decision, 06/12/2026: « tous les composants utilisés dans l'app doivent être
 * de shadcn, pas natifs »).
 *
 * In `apps/web` and `packages/ui/src` (tests excluded), each source file (`.tsx`, `.jsx`,
 * `.ts`, `.js`, `.mjs`, `.cjs`) is parsed (Babel, TypeScript, JSX where the extension allows
 * it) and fails on:
 *
 * - a native control shadcn covers: `<button>`, `<input>`, `<select>`, `<textarea>`,
 *   `<label>`, `<fieldset>`/`<legend>`, `<table>` and its parts, `<progress>`, `<hr>`,
 *   `<dialog>`, `<details>`/`<summary>`, `<datalist>`/`<option>`/`<optgroup>` — in JSX or
 *   through `createElement("button")`;
 * - a native tooltip: a `title` (attribute, spread object or `createElement` props) on a
 *   lowercase (DOM) element except `<iframe>` (whose title is its required name), or on a
 *   component that passes it to its DOM element: the shadcn primitives (`Button`, `Input`…),
 *   `Link` (`next/link`) and `Image` (`next/image`);
 * - a native control through `type` on an input: a picker (`date|time|datetime-local|month|
 *   week|color`), `checkbox`, `radio`, `range`, `number`, or a `type={…}` the check cannot read
 *   (anything but literals, or a choice between literals);
 * - a native dialog box: `alert()`, `confirm()`, `prompt()` (bare, or on `window`,
 *   `globalThis` or `self`), unless the call resolves to a binding the file declares in scope;
 * - a native scroll: an `overflow-auto|scroll` (`-x-`/`-y-` too, `!` important or arbitrary
 *   `[overflow:auto]`) class, in a string, a template or a `+` join, a class name built
 *   from `overflow-${…}` the check cannot read, or an inline `overflow*: auto|scroll` style
 *   — a scrolling area is a `ScrollArea`.
 *
 * Structural and semantic elements (`section`, `nav`, `ul`, `form`, `output`, `a`, `img`…)
 * stay native: shadcn has no component for them. The shadcn primitives of
 * `packages/ui/src/components` (`PRIMITIVES`) wrap the native elements on purpose: only the
 * native scroll rule applies to them (story 01-07: no native scrollbar anywhere, the
 * dialogs, drawers and selects included), except `scroll-area.tsx`, the one place a scroll
 * is native (its bar hidden by Radix). A stylesheet (`.css`) fails on an
 * `overflow(-x|-y|-block|-inline): auto|scroll` declaration (one or two values, any case, over
 * several lines) or a Tailwind `@apply` of an overflow scroll class.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';

const SCOPES = ['apps/web/', 'packages/ui/src/'];
const SOURCE = /\.(tsx|jsx|ts|js|mjs|cjs)$/;
const STYLESHEET = /\.css$/;
/** The one file where a scroll is native: Radix's viewport, its bar hidden, drawn by ScrollBar. */
export const SCROLL_AREA = 'packages/ui/src/components/scroll-area.tsx';
// One or two values (`overflow: hidden auto`), any case, the logical axes too; `\s` spans a declaration split over lines.
const CSS_SCROLL = /(?:^|[\s{;])overflow(?:-[xy]|-block|-inline)?\s*:\s*(?:[a-z-]+\s+)?(?:auto|scroll)\b/gi;
/** A Tailwind `@apply` list, read like a class string. */
const CSS_APPLY = /@apply\s+([^;{}]+)/gi;
/** An inline overflow value that scrolls: `auto`, `scroll`, or a two-value `hidden auto`. */
const SCROLL_VALUE = /^\s*(?:[a-z-]+\s+)?(?:auto|scroll)\s*$/i;
const IGNORED = /(^|\/)(__tests__|node_modules|\.next)\/|\.(test|spec)\.[cm]?[jt]sx?$|\.d\.ts$/;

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
// Components that spread their props on one DOM element: a `title` there is the browser's tooltip.
const DOM_COMPONENTS = new Set(['Button', 'Input', 'Textarea', 'Label', 'Badge', 'Toggle', 'InputGroupInput', 'InputGroupButton', 'InputOTP', 'Link', 'Image']);
// Modules whose components forward a `title` to their DOM element.
const FORWARDING_MODULES = new Set(['next/link', 'next/image', ...[...PRIMITIVES].map((file) => file.replace(/^packages\/ui\/src\/components\/(.*)\.tsx$/, '@binah/ui/components/$1'))]);
const TITLE_EXEMPT = new Set(['iframe']);
const PICKERS = new Set(['date', 'time', 'datetime-local', 'month', 'week', 'color']);
const TYPE_SWAPS = { checkbox: 'Checkbox', radio: 'RadioGroup', range: 'Slider', number: 'Input with inputMode="numeric"' };
const DIALOG_BOXES = new Set(['alert', 'confirm', 'prompt']);
const GLOBALS = new Set(['window', 'globalThis', 'self']);
const SCROLL_CLASS = /(?:^|[\s"'`:!])overflow(?:-[xy])?-(?:auto|scroll)(?![\w-])|\[overflow(?:-[xy])?:(?:auto|scroll)\]/;
/** A piece the check cannot read (`\0`) right where `overflow-` wants its value. */
const DYNAMIC_SCROLL = /(?:^|[\s"'`:!])overflow-(?:[xy]-)?\0/;
const STYLE_OVERFLOW = new Set(['overflow', 'overflowX', 'overflowY', 'overflowBlock', 'overflowInline', 'overflow-x', 'overflow-y', 'overflow-block', 'overflow-inline']);
const UNKNOWN = '\0';
const MAX_VARIANTS = 64;
const META = new Set(['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments']);

export function inScope(file) {
  if (!SCOPES.some((scope) => file.startsWith(scope))) return false;
  if (!SOURCE.test(file) || IGNORED.test(file)) return false;
  return !PRIMITIVES.has(file);
}

/** Files checked for a native scroll only: the shadcn primitives (but ScrollArea) and the stylesheets. */
export function inScrollScope(file) {
  if (!SCOPES.some((scope) => file.startsWith(scope)) || IGNORED.test(file)) return false;
  if (STYLESHEET.test(file)) return true;
  return PRIMITIVES.has(file) && file !== SCROLL_AREA;
}

/** `overflow: auto|scroll` declarations in a stylesheet: `{ line, rule, hint }`. */
export function findScrollInCss(source) {
  const found = [];
  // Comments out, lines kept (a comment can say `overflow: auto` without declaring it).
  const code = source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
  const lineOf = (index) => code.slice(0, index).split('\n').length;
  const lines = new Set();
  for (const m of code.matchAll(CSS_SCROLL)) lines.add(lineOf(m.index + m[0].search(/overflow/i)));
  for (const m of code.matchAll(CSS_APPLY)) if (SCROLL_CLASS.test(` ${m[1]}`)) lines.add(lineOf(m.index));
  for (const line of [...lines].sort((a, b) => a - b)) found.push({ line, rule: 'overflow scroll', hint: 'a scrolling area is a ScrollArea from @binah/ui' });
  return found;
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

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod', 'ClassPrivateMethod']);
const BLOCKS = new Set(['Program', 'BlockStatement', 'StaticBlock', 'ForStatement', 'ForInStatement', 'ForOfStatement', 'SwitchStatement', 'CatchClause']);

/** The names a binding pattern declares (`{ a, b: [c] }` → a, c). */
function patternNames(node, out = []) {
  if (!node) return out;
  if (node.type === 'Identifier') out.push(node.name);
  else if (node.type === 'ObjectPattern') node.properties.forEach((p) => patternNames(p.type === 'RestElement' ? p.argument : p.value, out));
  else if (node.type === 'ArrayPattern') node.elements.forEach((e) => patternNames(e, out));
  else if (node.type === 'AssignmentPattern') patternNames(node.left, out);
  else if (node.type === 'RestElement') patternNames(node.argument, out);
  else if (node.type === 'TSParameterProperty') patternNames(node.parameter, out);
  return out;
}

/** The names a statement declares in the scope it sits in. */
function statementNames(statement) {
  let node = statement;
  if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') node = node.declaration;
  if (!node) return [];
  if ((node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') && node.id) return [node.id.name];
  if (node.type === 'VariableDeclaration') return node.declarations.flatMap((d) => patternNames(d.id));
  if (node.type === 'ImportDeclaration') return node.specifiers.map((s) => s.local.name);
  return [];
}

/** `var` hoists to the function (or the program): the names of a body's `var`s, nested blocks included. */
function varNames(node, out = []) {
  for (const child of children(node)) {
    if (FUNCTIONS.has(child.type) || child.type === 'ClassBody') continue;
    if (child.type === 'VariableDeclaration' && child.kind === 'var') out.push(...child.declarations.flatMap((d) => patternNames(d.id)));
    varNames(child, out);
  }
  return out;
}

/** The bindings a scope node opens, or null when the node opens no scope. */
function scopeNames(node) {
  if (FUNCTIONS.has(node.type)) {
    const names = node.params.flatMap((p) => patternNames(p));
    if (node.type === 'FunctionExpression' && node.id) names.push(node.id.name);
    if (node.body?.type === 'BlockStatement') names.push(...varNames(node.body));
    return new Set(names);
  }
  if (!BLOCKS.has(node.type)) return null;
  const names = [];
  if (node.type === 'Program') names.push(...varNames(node));
  if (node.type === 'CatchClause') names.push(...patternNames(node.param));
  if (node.type === 'ForStatement' && node.init?.type === 'VariableDeclaration') names.push(...statementNames(node.init));
  if ((node.type === 'ForInStatement' || node.type === 'ForOfStatement') && node.left.type === 'VariableDeclaration') names.push(...statementNames(node.left));
  const body = node.type === 'SwitchStatement' ? node.cases.flatMap((c) => c.consequent) : Array.isArray(node.body) ? node.body : [];
  for (const statement of body) names.push(...statementNames(statement));
  return new Set(names);
}

/** Walks the tree, `visit(node, parent, resolves)`; `resolves(name)` says if `name` is bound where `node` is. */
function walk(node, visit, scopes = [], parent = null) {
  const own = scopeNames(node);
  const stack = own ? [...scopes, own] : scopes;
  visit(node, parent, (name) => stack.some((scope) => scope.has(name)));
  for (const child of children(node)) walk(child, visit, stack, node);
}

/**
 * The strings an expression can be, as far as the source says: literals, templates, `+` joins,
 * `a ? b : c` and `a || b`; what it cannot read is `\0`.
 */
function variants(node) {
  if (!node) return [UNKNOWN];
  switch (node.type) {
    case 'StringLiteral':
      return [node.value];
    case 'NumericLiteral':
      return [String(node.value)];
    case 'TemplateLiteral': {
      let out = [node.quasis[0].value.cooked ?? node.quasis[0].value.raw];
      node.expressions.forEach((expression, i) => {
        const quasi = node.quasis[i + 1].value.cooked ?? node.quasis[i + 1].value.raw;
        const parts = variants(expression);
        out = out.flatMap((head) => parts.map((part) => head + part + quasi)).slice(0, MAX_VARIANTS);
      });
      return out;
    }
    case 'BinaryExpression':
      if (node.operator !== '+') return [UNKNOWN];
      return variants(node.left)
        .flatMap((left) => variants(node.right).map((right) => left + right))
        .slice(0, MAX_VARIANTS);
    case 'ConditionalExpression':
      return [...variants(node.consequent), ...variants(node.alternate)];
    case 'LogicalExpression':
      return [...variants(node.left), ...variants(node.right)];
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
    case 'ParenthesizedExpression':
      return variants(node.expression);
    default:
      return [UNKNOWN];
  }
}

const attrName = (attr) => (attr.type === 'JSXAttribute' ? attr.name.name : null);
const attrVariants = (attr) => {
  const value = attr.value;
  if (!value) return [''];
  if (value.type === 'StringLiteral') return [value.value];
  if (value.type === 'JSXExpressionContainer') return variants(value.expression);
  return [UNKNOWN];
};
const keyName = (property) =>
  property.type === 'ObjectProperty' && !property.computed
    ? property.key.type === 'Identifier'
      ? property.key.name
      : property.key.type === 'StringLiteral'
        ? property.key.value
        : null
    : property.type === 'ObjectProperty' && property.key.type === 'StringLiteral'
      ? property.key.value
      : null;
/** The `{ title, type… }` an element gets: its attributes, and the keys of spread object literals. */
function props(attributes) {
  const out = [];
  for (const attr of attributes) {
    if (attr.type === 'JSXAttribute') out.push({ name: attr.name.name, values: () => attrVariants(attr) });
    else if (attr.type === 'JSXSpreadAttribute' && attr.argument.type === 'ObjectExpression') out.push(...objectProps(attr.argument));
  }
  return out;
}
function objectProps(object) {
  const out = [];
  for (const property of object.properties) {
    if (property.type === 'SpreadElement' && property.argument.type === 'ObjectExpression') out.push(...objectProps(property.argument));
    const name = keyName(property);
    if (name) out.push({ name, values: () => variants(property.value) });
  }
  return out;
}

/** Local names of components that forward `title` to their DOM element (imported from FORWARDING_MODULES). */
function forwardingImports(ast) {
  const names = new Set();
  for (const statement of ast.program.body)
    if (statement.type === 'ImportDeclaration' && FORWARDING_MODULES.has(statement.source.value))
      for (const specifier of statement.specifiers) names.add(specifier.local.name);
  return names;
}

/** Native elements in one file's source: `{ line, rule, hint }`. `file` picks the parser (no JSX in `.ts`). */
export function findNativeIn(source, file = 'source.tsx') {
  const typescript = /\.[cm]?tsx?$/.test(file);
  const jsx = !/\.[cm]?ts$/.test(file);
  const plugins = [...(typescript ? ['typescript'] : []), ...(jsx ? ['jsx'] : [])];
  const ast = parse(source, { sourceType: 'module', plugins, errorRecovery: true });
  const forwarders = forwardingImports(ast);
  const found = [];
  const seen = new Set();
  const add = (node, rule, hint) => {
    const key = `${node.loc.start.line} ${rule}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ line: node.loc.start.line, rule, hint });
  };
  const forwardsTitle = (tag) => (/^[a-z]/.test(tag) ? !TITLE_EXEMPT.has(tag) : DOM_COMPONENTS.has(tag) || forwarders.has(tag));

  /** One element (JSX or `createElement`): its tag (a name) and its props. */
  function element(node, tag, elementProps) {
    const dom = /^[a-z]/.test(tag);
    if (dom && BANNED[tag]) add(node, `<${tag}>`, `use ${BANNED[tag]} from @binah/ui`);
    if (forwardsTitle(tag) && elementProps.some((p) => p.name === 'title')) add(node, `title on <${tag}>`, 'use Tooltip from @binah/ui');
    const type = elementProps.find((p) => p.name === 'type');
    if ((tag === 'input' || tag === 'Input') && type) {
      for (const value of type.values()) {
        if (value.includes(UNKNOWN)) add(node, 'type={…}', 'a dynamic type: write the literal types (a ? "text" : "password") so the check can read them');
        else if (PICKERS.has(value)) add(node, `type="${value}"`, 'a native picker: use Calendar/Popover or a shadcn picker');
        else if (TYPE_SWAPS[value]) add(node, `type="${value}"`, `use ${TYPE_SWAPS[value]} from @binah/ui`);
      }
    }
  }

  walk(ast.program, (node, parent, resolves) => {
    if (node.type === 'JSXOpeningElement' && node.name.type === 'JSXIdentifier') element(node, node.name.name, props(node.attributes));
    if (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') {
      const callee = node.callee;
      // createElement("button", { title }) — React's or the document's.
      const creates =
        (callee.type === 'Identifier' && callee.name === 'createElement') ||
        ((callee.type === 'MemberExpression' || callee.type === 'OptionalMemberExpression') && !callee.computed && callee.property.name === 'createElement');
      if (creates && node.arguments[0]) {
        const first = node.arguments[0];
        const tag = first.type === 'StringLiteral' ? first.value : first.type === 'Identifier' ? first.name : null;
        const second = node.arguments[1];
        if (tag) element(node, tag, second?.type === 'ObjectExpression' ? objectProps(second) : []);
      }
      let name = null;
      if (callee.type === 'Identifier') name = resolves(callee.name) ? null : callee.name;
      else if ((callee.type === 'MemberExpression' || callee.type === 'OptionalMemberExpression') && callee.object.type === 'Identifier' && GLOBALS.has(callee.object.name) && !resolves(callee.object.name))
        name = callee.computed ? (callee.property.type === 'StringLiteral' ? callee.property.value : null) : callee.property.name;
      if (name && DIALOG_BOXES.has(name)) add(node, `${name}()`, 'use AlertOverlay or a toast from @binah/ui');
    }
    // Inline style: { overflow: "auto" }, { overflowY: "scroll" }.
    if (node.type === 'ObjectProperty' && STYLE_OVERFLOW.has(keyName(node) ?? '') && variants(node.value).some((v) => typeof v === 'string' && SCROLL_VALUE.test(v)))
      add(node, 'overflow scroll', 'a scrolling area is a ScrollArea from @binah/ui');
    // Class strings: a literal, or the whole of a template / `+` join (not its pieces again).
    const piece = parent && ((parent.type === 'BinaryExpression' && parent.operator === '+') || parent.type === 'TemplateLiteral');
    const text =
      node.type === 'StringLiteral' || node.type === 'TemplateLiteral' || (node.type === 'BinaryExpression' && node.operator === '+')
        ? piece
          ? null
          : variants(node)
        : null;
    if (text?.some((t) => SCROLL_CLASS.test(` ${t}`) || DYNAMIC_SCROLL.test(` ${t}`)))
      add(node, 'overflow scroll', 'a scrolling area is a ScrollArea from @binah/ui');
  });
  return found;
}

/** Native elements in the given files: `{ file, line, rule, hint }`. */
export function findNative(files, read) {
  const found = [];
  for (const file of files.filter((f) => inScope(f) || inScrollScope(f))) {
    let source;
    try {
      source = read(file);
    } catch {
      continue; // tracked but deleted in the working tree
    }
    const items = STYLESHEET.test(file)
      ? findScrollInCss(source)
      : findNativeIn(source, file).filter((item) => inScope(file) || item.rule === 'overflow scroll');
    for (const item of items) found.push({ file, ...item });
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
