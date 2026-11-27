#!/usr/bin/env node
/**
 * Missing-message check (`pnpm run lint`): every key the web app asks next-intl for
 * exists in `apps/web/messages/fr.json`.
 *
 * It reads each translator declaration — `const t = useTranslations("ns")`,
 * `await getTranslations("ns")` or `getTranslations({ namespace: "ns" })` — then each
 * call of that translator (`t("key")`, `t.rich`, `t.markup`, `t.raw`; `t.has` is
 * skipped: it asks whether a key exists). A template-literal key is checked up to
 * its static prefix (`t(\`conditions.${c}\`)` needs `conditions` to be a group).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MESSAGES = 'apps/web/messages/fr.json';
const SCOPE = 'apps/web/';
const SOURCE = /\.(tsx?|jsx?|mts)$/;
const IGNORED = /(^|\/)(__tests__|node_modules|\.next)\/|\.test\.[jt]sx?$/;

const DECLARATION =
  /\b(?:const|let)\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(\s*(?:(["'`])([\w.]*)\2|\{[^}]*?\bnamespace\s*:\s*(["'`])([\w.]*)\4[^}]*\}|[^)]*)?\s*\)/g;

function lookup(messages, path) {
  return path.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), messages);
}

export function findMissingKeys(files, read, messages) {
  const missing = [];
  for (const file of files) {
    if (!file.startsWith(SCOPE) || !SOURCE.test(file) || IGNORED.test(file)) continue;
    const text = read(file);
    const translators = new Map();
    for (const m of text.matchAll(DECLARATION)) translators.set(m[1], m[3] ?? m[5] ?? '');
    if (translators.size === 0) continue;

    const names = [...translators.keys()].join('|');
    const call = new RegExp(`(?<![\\w.])(${names})(?:\\.(rich|markup|raw|has))?\\(\\s*(["'\`])((?:(?!\\3).)*)\\3`, 'g');
    text.split('\n').forEach((line, index) => {
      for (const m of line.matchAll(call)) {
        if (m[2] === 'has') continue;
        const namespace = translators.get(m[1]);
        const dynamic = m[3] === '`' && m[4].includes('${');
        const key = dynamic ? m[4].slice(0, m[4].indexOf('${')).replace(/\.$/, '') : m[4];
        const path = [namespace, key].filter(Boolean).join('.');
        const node = lookup(messages, path);
        const ok = dynamic ? node && typeof node === 'object' : typeof node === 'string';
        if (!ok) missing.push(`${file}:${index + 1} ${path}`);
      }
    });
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
