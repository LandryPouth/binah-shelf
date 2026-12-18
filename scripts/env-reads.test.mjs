import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { envReads, unlisted } from './env-reads.mjs';

function project(files) {
  const root = mkdtempSync(join(tmpdir(), 'env-reads-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

test('finds every way the code reads a variable', () => {
  const root = project({
    'a.ts': "const a = process.env.ALPHA; const b = process.env['BRAVO'];",
    'b.ts': "export function f(env: NodeJS.ProcessEnv = process.env) { return env.CHARLIE ?? env?.DELTA ?? env['ECHO']; }",
    'c.ts': "const x = (env: NodeJS.ProcessEnv) => whole(env, 'FOXTROT', 1); limitFrom('GOLF', 3); ipLimit('HOTEL', 10); void process.env;",
    'd.ts': "export const SOME_VARIABLES = ['INDIA', 'JULIET'] as const; const KEYS = { a: ['KILO', 'LIMA'] }; process.env;",
  });
  assert.deepEqual(
    [...envReads(root).keys()].sort(),
    ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL', 'INDIA', 'JULIET', 'KILO', 'LIMA'],
  );
});

test('ignores comments, tests and files that never touch the environment', () => {
  const root = project({
    'a.ts': '// process.env.IN_A_COMMENT\n/* env.IN_A_BLOCK */ const url = "http://x"; process.env;',
    'a.spec.ts': 'process.env.IN_A_SPEC',
    '__tests__/b.test.ts': 'process.env.IN_A_TEST',
    'c.ts': "const code = 'NOT_A_VARIABLE'; throw new Error('SOME_CODE'); process.env;",
    'd.ts': 'const value = process.env_like.NOT_READ_EITHER; export const unrelated = 1;',
  });
  assert.deepEqual([...envReads(root).keys()], []);
});

test('names an unlisted variable with the files reading it', () => {
  const root = project({ 'src/x.ts': 'process.env.LISTED; process.env.FORGOTTEN;' });
  assert.deepEqual(unlisted(root, ['LISTED']), ['FORGOTTEN (src/x.ts)']);
});
