import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TURBO = fileURLToPath(new URL('../node_modules/.bin/turbo', import.meta.url));

// turbo runs tasks in strict env mode: a variable not declared on the task never
// reaches it. In CI there is no apps/api/.env, so the API tests and the OpenAPI
// export only see the database URL when turbo.json declares it.
function taskEnv(task) {
  const r = spawnSync(TURBO, ['run', task, '--filter', '@binah/api', '--dry=json'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const found = JSON.parse(r.stdout).tasks.find((t) => t.taskId === `@binah/api#${task}`);
  assert.ok(found, `no @binah/api#${task} in the dry run`);
  return found.environmentVariables.specified;
}

test('the API test task receives the database URLs and the number of e2e groups from the environment', () => {
  const env = taskEnv('test');
  const declared = [...(env.env ?? []), ...(env.passThroughEnv ?? [])];
  assert.ok(declared.includes('DATABASE_URL'), JSON.stringify(env));
  assert.ok(declared.includes('TEST_DATABASE_URL'), JSON.stringify(env));
  assert.ok(declared.includes('E2E_GROUPS'), JSON.stringify(env));
});

test('the OpenAPI export receives DATABASE_URL from the environment', () => {
  const env = taskEnv('generate:openapi');
  const declared = [...(env.env ?? []), ...(env.passThroughEnv ?? [])];
  assert.ok(declared.includes('DATABASE_URL'), JSON.stringify(env));
});

test('the API tests are never served from the turbo cache (database state is not in the hash)', () => {
  const r = spawnSync(TURBO, ['run', 'test', '--filter', '@binah/api', '--dry=json'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const task = JSON.parse(r.stdout).tasks.find((t) => t.taskId === '@binah/api#test');
  assert.equal(task.resolvedTaskDefinition.cache, false);
});
