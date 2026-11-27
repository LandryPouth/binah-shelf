import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMissingKeys } from './check-messages.mjs';

const messages = {
  app: { name: 'Binah Shelf' },
  nav: { home: 'Accueil', tabs: { cart: 'Panier' } },
  book: { conditions: { NEW: 'Neuf' } },
};

const check = (files) => findMissingKeys(Object.keys(files), (f) => files[f], messages);

test('flags missing key: a key used in code but absent from fr.json is named with its file and line', () => {
  const files = {
    'apps/web/app/page.tsx': 'const t = useTranslations("nav");\nreturn t("home") + t("search");\n',
  };
  assert.deepEqual(check(files), ['apps/web/app/page.tsx:2 nav.search']);
});

test('reads the namespace of getTranslations, awaited or with an options object', () => {
  const files = {
    'apps/web/app/layout.tsx': [
      'const t = await getTranslations("app");',
      'const tn = await getTranslations({ locale, namespace: "nav" });',
      't("name"); t("missing"); tn("tabs.cart"); tn("tabs.gone");',
    ].join('\n'),
  };
  assert.deepEqual(check(files), ['apps/web/app/layout.tsx:3 app.missing', 'apps/web/app/layout.tsx:3 nav.tabs.gone']);
});

test('a translator without namespace resolves full paths', () => {
  const files = { 'apps/web/x.tsx': 'const t = useTranslations();\nt("app.name"); t("app.nope");' };
  assert.deepEqual(check(files), ['apps/web/x.tsx:2 app.nope']);
});

test('t.rich, t.markup and t.raw are checked like t', () => {
  const files = { 'apps/web/x.tsx': 'const t = useTranslations("app");\nt.rich("name"); t.raw("gone");' };
  assert.deepEqual(check(files), ['apps/web/x.tsx:2 app.gone']);
});

test('a dynamic key is checked up to its static prefix', () => {
  const files = {
    'apps/web/x.tsx': 'const t = useTranslations("book");\nt(`conditions.${c}`); t(`states.${c}`);',
  };
  assert.deepEqual(check(files), ['apps/web/x.tsx:2 book.states']);
});

test('a key that names a group of messages, not a message, is missing', () => {
  const files = { 'apps/web/x.tsx': 'const t = useTranslations("nav");\nt("tabs");' };
  assert.deepEqual(check(files), ['apps/web/x.tsx:2 nav.tabs']);
});

test('an unknown namespace is reported once per call', () => {
  const files = { 'apps/web/x.tsx': 'const t = useTranslations("ghost");\nt("a");' };
  assert.deepEqual(check(files), ['apps/web/x.tsx:2 ghost.a']);
});

test('test files are not checked', () => {
  const files = { 'apps/web/__tests__/x.test.tsx': 'const t = useTranslations("nav");\nt("nope");' };
  assert.deepEqual(check(files), []);
});

test('reads a call split over several lines, as Prettier writes long ones', () => {
  const files = { 'apps/web/x.tsx': 'const t = useTranslations("nav");\nt(\n  "ghost",\n);' };
  assert.deepEqual(check(files), ['apps/web/x.tsx:2 nav.ghost']);
});

test('a template key with no static prefix cannot be checked and fails', () => {
  const files = { 'apps/web/x.tsx': 'const t = useTranslations("nav");\nt(`${page}.ghost`);' };
  assert.deepEqual(check(files), ['apps/web/x.tsx:2 <key of t() has no static part>']);
});

test('a key held in a variable cannot be checked and fails', () => {
  const files = { 'apps/web/x.tsx': 'const t = useTranslations("nav");\nt(key);' };
  assert.deepEqual(check(files), ['apps/web/x.tsx:2 <key of t() has no static part>']);
});

test('a reasoned ignore comment on the line above lets one call through', () => {
  const files = {
    'apps/web/x.tsx': [
      'const t = useTranslations("nav");',
      '// check-messages-ignore: proven by a test over the list',
      't(`${page}.ghost`);',
      '// check-messages-ignore:',
      't(`${page}.ghost`);',
    ].join('\n'),
  };
  assert.deepEqual(check(files), ['apps/web/x.tsx:5 <key of t() has no static part>']);
});

test('each function resolves its own translator: two components, two namespaces', () => {
  const files = {
    'apps/web/x.tsx': [
      'function A() { const t = useTranslations("nav"); return t("home"); }',
      'function B() { const t = useTranslations("app"); return t("home"); }',
    ].join('\n'),
  };
  assert.deepEqual(check(files), ['apps/web/x.tsx:2 app.home']);
});

test('an inner function sees the translator of its outer scope', () => {
  const files = { 'apps/web/x.tsx': 'function A() { const t = useTranslations("nav"); const f = () => t("ghost"); }' };
  assert.deepEqual(check(files), ['apps/web/x.tsx:1 nav.ghost']);
});

test('a hook imported under an alias is followed', () => {
  const files = {
    'apps/web/x.tsx': [
      'import { useTranslations as useT } from "next-intl";',
      'import { getTranslations as getT } from "next-intl/server";',
      'const t = useT("nav"); t("ghost");',
      'async function P() { const s = await getT("app"); s("nope"); }',
    ].join('\n'),
  };
  assert.deepEqual(check(files), ['apps/web/x.tsx:3 nav.ghost', 'apps/web/x.tsx:4 app.nope']);
});

test('a namespace that is not a literal cannot be checked and fails', () => {
  const files = { 'apps/web/x.tsx': 'const t = useTranslations(ns);\nt("home");' };
  assert.deepEqual(check(files), ['apps/web/x.tsx:1 <namespace of t is not a literal>']);
});

test('a call in a comment or a string is not a call', () => {
  const files = { 'apps/web/x.tsx': 'const t = useTranslations("nav");\n// t("old")\nconst s = \'t("gone")\';' };
  assert.deepEqual(check(files), []);
});

test('t.has asks whether a key exists and is not checked', () => {
  const files = { 'apps/web/x.tsx': 'const t = useTranslations("nav");\nt.has("maybe");' };
  assert.deepEqual(check(files), []);
});

test('the command fails naming the missing key (run on a scratch repository)', async () => {
  const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawnSync, execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const root = mkdtempSync(join(tmpdir(), 'check-messages-'));
  try {
    mkdirSync(join(root, 'apps/web/messages'), { recursive: true });
    mkdirSync(join(root, 'apps/web/app'), { recursive: true });
    writeFileSync(join(root, 'apps/web/messages/fr.json'), JSON.stringify({ nav: { home: 'Accueil' } }));
    writeFileSync(join(root, 'apps/web/app/page.tsx'), 'const t = useTranslations("nav");\nt("home"); t("search");\n');
    // A git hook exports GIT_DIR / GIT_INDEX_FILE: without dropping them, `git init` here
    // would re-initialise the repository running the hook instead of the scratch one.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
    execFileSync('git', ['init', '-q'], { cwd: root, env });
    const script = fileURLToPath(new URL('./check-messages.mjs', import.meta.url));
    const run = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8', env });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /apps\/web\/app\/page\.tsx:2 nav\.search/);
  } finally {
    // Removed even when an assertion fails.
    rmSync(root, { recursive: true, force: true });
  }
});
