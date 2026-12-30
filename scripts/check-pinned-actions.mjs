#!/usr/bin/env node
/**
 * Fails when a GitHub workflow or a composite action uses an action by tag or branch (story 13-02):
 * a tag can be moved to other code at any time, a full commit SHA cannot. The files are read as YAML,
 * so every way to write `uses` counts. Local actions (`./…`) are read in turn; docker images by
 * digest are fine. Dependabot keeps the SHAs current (`.github/dependabot.yml`).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAlias, isScalar, LineCounter, parseDocument, visit } from 'yaml';

const FULL_SHA = /@[0-9a-f]{40}$/;
const DOCKER_DIGEST = /^docker:\/\/[^@\s]+@sha256:[0-9a-f]{64}$/;

/** Every `uses` of `text`, at any depth, with its line. Throws when the file is not valid YAML. */
function usesOf(file, text) {
  const lines = new LineCounter();
  const document = parseDocument(text, { lineCounter: lines });
  if (document.errors.length) throw new Error(`${file}: ${document.errors[0].message}`);
  const found = [];
  visit(document, {
    Pair(_, pair) {
      const key = isAlias(pair.key) ? pair.key.resolve(document) : pair.key;
      if (!isScalar(key) || key.value !== 'uses') return;
      const value = pair.value?.toJS(document);
      if (typeof value === 'string') found.push({ action: value.trim(), line: lines.linePos(pair.value.range[0]).line });
    },
  });
  return found;
}

/** Each `uses` of `text` not pinned to a full SHA, as « file:line action — what to do ». */
export function unpinnedActions(file, text) {
  return usesOf(file, text)
    .filter(({ action }) => !action.startsWith('./') && !FULL_SHA.test(action) && !DOCKER_DIGEST.test(action))
    .map(({ action, line }) => {
      const name = action.split('@')[0];
      const ref = action.includes('@') ? action.slice(action.indexOf('@') + 1) : 'latest';
      return `${file}:${line} ${action} — pin it to a full 40-character commit SHA (uses: ${name}@<sha> # ${ref})`;
    });
}

/** The same for a whole repository: every YAML file under `.github`, and each local action they name. */
export function unpinnedInRepository(root) {
  const queue = readdirSync(join(root, '.github'), { recursive: true })
    .map((file) => posix.join('.github', file.replaceAll('\\', '/')))
    .filter((file) => /\.ya?ml$/.test(file));
  const seen = new Set();
  const offenders = [];
  for (const file of queue) {
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(join(root, file), 'utf8');
    offenders.push(...unpinnedActions(file, text));
    for (const { action } of usesOf(file, text)) {
      if (!action.startsWith('./')) continue;
      const folder = posix.normalize(action);
      queue.push(...['action.yml', 'action.yaml'].map((name) => posix.join(folder, name)).filter((name) => existsSync(join(root, name))));
    }
  }
  return offenders;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const offenders = unpinnedInRepository(fileURLToPath(new URL('../', import.meta.url)));
  if (offenders.length) {
    console.error(`Actions used by tag or branch (story 13-02):\n${offenders.map((o) => `  ${o}`).join('\n')}`);
    process.exit(1);
  }
}
