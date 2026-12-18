/*
 * The environment variables a folder's source reads (story 13-01), for the tests that compare them
 * with the lists of apps/api/src/common/config/env.ts and apps/web/lib/env.ts. Only files that
 * touch the environment (`process.env` or a `ProcessEnv` parameter) are read, comments removed.
 * A read is:
 *   - `process.env.X`, `env.X`, `env?.X`, `process.env['X']`, `env['X']`;
 *   - a name handed to a reading helper: `helper(env, 'X'…)`, `limitFrom('X'…)`, `ipLimit('X'…)`;
 *   - a name in a constant listing variables: `const …VARIABLES = […]`, `…KEYS`, `…OPT_IN`.
 * A new way of reading a variable by a name held elsewhere needs its pattern here.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const NAME = '[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*';
const READS = [
  new RegExp(`\\b(?:process\\.)?env\\??\\.(${NAME})\\b`, 'g'),
  new RegExp(`\\b(?:process\\.)?env(?:\\?\\.)?\\[\\s*['"\`](${NAME})['"\`]\\s*\\]`, 'g'),
  new RegExp(`\\(\\s*env\\s*,\\s*['"](${NAME})['"]`, 'g'),
  new RegExp(`\\b(?:limitFrom|ipLimit)\\(\\s*['"](${NAME})['"]`, 'g'),
];
const LISTS = /\b(?:const|let)\s+\w*(?:VARIABLES|KEYS|OPT_IN)\w*\b[^=]*=\s*([\s\S]*?)(?:;\s*$|\bas const\b)/gm;
const SKIPPED = new Set(['node_modules', '.next', 'dist', 'generated', 'coverage', '__tests__', 'test', 'e2e']);

function sources(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIPPED.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.(ts|tsx|mts|mjs)$/.test(entry) && !/\.(spec|test)\.|\.d\.ts$|^vitest\.config/.test(entry)) out.push(path);
  }
  return out;
}

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

/** Every variable read under `root`, each with the files reading it (relative to `root`). */
export function envReads(root) {
  const reads = new Map();
  const add = (name, file) => (reads.get(name) ?? reads.set(name, new Set()).get(name)).add(relative(root, file));
  for (const file of sources(root)) {
    const text = readFileSync(file, 'utf8');
    if (!/process\.env|ProcessEnv/.test(text)) continue;
    const code = stripComments(text);
    for (const pattern of READS) for (const match of code.matchAll(pattern)) add(match[1], file);
    for (const list of code.matchAll(LISTS))
      for (const name of list[1].matchAll(new RegExp(`['"](${NAME})['"]`, 'g'))) add(name[1], file);
  }
  return reads;
}

/** The read variables missing from `listed`, as « X (file, file) ». */
export function unlisted(root, listed) {
  const known = new Set(listed);
  return [...envReads(root)].filter(([name]) => !known.has(name)).map(([name, files]) => `${name} (${[...files].join(', ')})`);
}
