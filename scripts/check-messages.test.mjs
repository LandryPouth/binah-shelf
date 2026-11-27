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

test('the command fails naming the missing key (run on a scratch repository)', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawnSync, execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const root = mkdtempSync(join(tmpdir(), 'check-messages-'));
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
  const { rmSync } = await import('node:fs');
  rmSync(root, { recursive: true, force: true });
});
