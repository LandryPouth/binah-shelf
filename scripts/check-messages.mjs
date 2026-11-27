#!/usr/bin/env node
/**
 * Missing-message check (`pnpm run lint`): every key the web app asks next-intl for
 * exists in `apps/web/messages/fr.json`.
 *
 * Each source file is parsed (Babel, TypeScript + JSX), so a call split over several
 * lines reads like any other. A translator is a variable bound to `useTranslations(…)`
 * or `await getTranslations(…)` — imported under its own name or an alias — and is
 * resolved in the function scope that declares it: two components of one file may
 * each have their own `t`. Each call of a translator (`t("key")`, `t.rich`,
 * `t.markup`, `t.raw`; `t.has` is skipped: it asks whether a key exists) is checked:
 *
 * - a string key must name a message (not a group);
 * - a template key is checked up to its static prefix (`t(\`conditions.${c}\`)` needs
 *   `conditions` to be a group); a template with no static prefix, or a key that is
 *   not a literal at all, cannot be checked and fails;
 * - a namespace that is not a literal cannot be checked and fails.
 *
 * Failing on what it cannot read keeps the check on the safe side. A call whose keys
 * are proven another way (a test over the list of keys) can say so on the line above:
 * `// check-messages-ignore: <why>` — the reason is required. Known limit: a
 * translator destructured or received as a parameter is not followed.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';

const MESSAGES = 'apps/web/messages/fr.json';
const SCOPE = 'apps/web/';
const SOURCE = /\.(tsx?|jsx?|mts)$/;
const IGNORED = /(^|\/)(__tests__|node_modules|\.next)\/|\.test\.[jt]sx?$/;
const HOOKS = new Set(['useTranslations', 'getTranslations']);
const HOOK_MODULES = new Set(['next-intl', 'next-intl/server']);
const METHODS = new Set(['rich', 'markup', 'raw']);
const FUNCTION = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod)$/;
const META = new Set(['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments']);

function lookup(messages, path) {
  return path.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), messages);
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

/** Local names the hooks are imported under (`useTranslations as useT`). */
function hookNames(program) {
  const names = new Set(HOOKS);
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || !HOOK_MODULES.has(statement.source.value)) continue;
    for (const spec of statement.specifiers) {
      if (spec.type === 'ImportSpecifier' && HOOKS.has(spec.imported.name ?? spec.imported.value)) names.add(spec.local.name);
    }
  }
  return names;
}

/** The namespace a hook call binds: a string, `''` for none, or `null` when it is not a literal. */
function namespaceOf(arg) {
  if (!arg) return '';
  if (arg.type === 'StringLiteral') return arg.value;
  if (arg.type === 'TemplateLiteral' && arg.expressions.length === 0) return arg.quasis[0].value.cooked;
  if (arg.type === 'ObjectExpression') {
    const prop = arg.properties.find((p) => p.type === 'ObjectProperty' && (p.key.name ?? p.key.value) === 'namespace');
    return prop ? namespaceOf(prop.value) : '';
  }
  return null;
}

function hookCall(init, hooks) {
  const call = init?.type === 'AwaitExpression' ? init.argument : init;
  return call?.type === 'CallExpression' && call.callee.type === 'Identifier' && hooks.has(call.callee.name) ? call : null;
}

/** Translators declared directly in a scope (its body, not nested functions). */
function declaredIn(root, hooks) {
  const found = new Map();
  const visit = (node) => {
    if (node !== root && FUNCTION.test(node.type)) return;
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      const call = hookCall(node.init, hooks);
      if (call) found.set(node.id.name, { namespace: namespaceOf(call.arguments[0]), line: node.loc.start.line });
    }
    children(node).forEach(visit);
  };
  visit(root);
  return found;
}

/** The key a translator call asks for: `{ key, dynamic }`, or `null` when it is not readable. */
function keyOf(arg) {
  if (arg?.type === 'StringLiteral') return { key: arg.value, dynamic: false };
  if (arg?.type === 'TemplateLiteral') {
    if (arg.expressions.length === 0) return { key: arg.quasis[0].value.cooked, dynamic: false };
    const prefix = arg.quasis[0].value.cooked.replace(/\.$/, '');
    return prefix ? { key: prefix, dynamic: true } : null;
  }
  return null;
}

function calleeOf(node) {
  const callee = node.callee;
  if (callee.type === 'Identifier') return { name: callee.name };
  if (callee.type === 'MemberExpression' && callee.object.type === 'Identifier' && !callee.computed) {
    return { name: callee.object.name, method: callee.property.name };
  }
  return {};
}

function checkFile(file, text, messages) {
  let ast;
  try {
    ast = parse(text, { sourceType: 'module', allowReturnOutsideFunction: true, plugins: ['typescript', 'jsx'] });
  } catch (error) {
    return [`${file}:${error.loc?.line ?? 1} <cannot parse: ${error.message}>`];
  }
  const hooks = hookNames(ast.program);
  const missing = [];
  const ignored = new Set(
    ast.comments.filter((c) => /^\s*check-messages-ignore:\s*\S/.test(c.value)).map((c) => c.loc.end.line + 1),
  );

  const walk = (node, scopes) => {
    if (node.type === 'Program' || FUNCTION.test(node.type)) {
      const own = declaredIn(node, hooks);
      for (const [name, { namespace, line }] of own) {
        if (namespace === null) missing.push(`${file}:${line} <namespace of ${name} is not a literal>`);
      }
      scopes = [own, ...scopes];
    }
    if (node.type === 'CallExpression') {
      const { name, method } = calleeOf(node);
      const translator = name ? scopes.find((scope) => scope.has(name))?.get(name) : undefined;
      if (translator && translator.namespace !== null && (method === undefined || METHODS.has(method))) {
        const line = node.loc.start.line;
        if (ignored.has(line)) return walkChildren(node, scopes);
        const asked = keyOf(node.arguments[0]);
        if (!asked) {
          missing.push(`${file}:${line} <key of ${name}() has no static part>`);
        } else {
          const path = [translator.namespace, asked.key].filter(Boolean).join('.');
          const found = lookup(messages, path);
          const ok = asked.dynamic ? found && typeof found === 'object' : typeof found === 'string';
          if (!ok) missing.push(`${file}:${line} ${path}`);
        }
      }
    }
    walkChildren(node, scopes);
  };
  const walkChildren = (node, scopes) => {
    for (const child of children(node)) walk(child, scopes);
  };
  walk(ast.program, []);
  return missing;
}

export function findMissingKeys(files, read, messages) {
  const missing = [];
  for (const file of files) {
    if (!file.startsWith(SCOPE) || !SOURCE.test(file) || IGNORED.test(file)) continue;
    const text = read(file);
    if (!/\b(?:useTranslations|getTranslations)\b/.test(text)) continue;
    missing.push(...checkFile(file, text, messages));
  }
  return missing;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', SCOPE], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean);
  const messages = JSON.parse(readFileSync(MESSAGES, 'utf8'));
  const missing = findMissingKeys(files, (f) => readFileSync(f, 'utf8'), messages);
  if (missing.length > 0) {
    console.error(`check-messages: keys used in code but absent from ${MESSAGES}:\n  ${missing.join('\n  ')}`);
    process.exit(1);
  }
}
