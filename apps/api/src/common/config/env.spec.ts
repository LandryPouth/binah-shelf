import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { API_ENV, productionProblems, startupRefusal } from './env.js';

const API_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));

/** `ci/production.example.env`: placeholders for every required variable, what CI builds with. */
function productionExample(): Record<string, string> {
  const text = readFileSync(`${REPO_ROOT}ci/production.example.env`, 'utf8');
  return Object.fromEntries(
    text
      .split('\n')
      .filter((line) => line.trim() && !line.startsWith('#'))
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
  );
}

const REQUIRED = API_ENV.filter((variable) => variable.requiredInProduction).map((variable) => variable.name);

describe('the production start-up check (story 13-01)', () => {
  it('names every required variable missing, in one refusal', () => {
    const refusal = startupRefusal({ NODE_ENV: 'production' });
    expect(refusal).toMatch(/refuses to start in production/);
    for (const name of REQUIRED.filter((name) => name !== 'NODE_ENV')) expect(refusal).toContain(`${name} is missing`);
  });

  it('lets the API start when every required variable is present', () => {
    expect(productionProblems(productionExample())).toEqual([]);
    expect(startupRefusal(productionExample())).toBeNull();
  });

  it('counts an unset NODE_ENV as production, as every module of the API does', () => {
    const { NODE_ENV: _mode, ...rest } = productionExample();
    expect(productionProblems(rest)).toEqual(['NODE_ENV is missing']);
  });

  it('checks nothing in development and tests, where the defaults stand in', () => {
    expect(startupRefusal({ NODE_ENV: 'development' })).toBeNull();
    expect(startupRefusal({ NODE_ENV: 'test' })).toBeNull();
  });

  it('refuses a malformed value by name and reason, never echoing it', () => {
    const env = {
      ...productionExample(),
      JWT_SECRET: 'short-secret-value',
      DATABASE_URL: 'mysql://user:hunter2@db/binah',
      SECOND_FACTOR_KEY: 'dG9vLXNob3J0',
      FRONTEND_URL: 'https://ok.example, not a url',
      HANDOVER_CODE_SECRET: '   ',
    };
    const refusal = startupRefusal(env) ?? '';
    expect(refusal).toContain('JWT_SECRET must be at least 32 bytes long');
    expect(refusal).toContain('DATABASE_URL must be a postgresql: or postgres: URL');
    expect(refusal).toContain('SECOND_FACTOR_KEY must be 32 bytes in base64');
    expect(refusal).toContain('FRONTEND_URL is not a URL');
    expect(refusal).toContain('HANDOVER_CODE_SECRET is missing');
    for (const value of ['short-secret-value', 'hunter2', 'dG9vLXNob3J0', 'not a url']) expect(refusal).not.toContain(value);
  });

  it('marks every secret of the list, and requires none of the tools-only variables', () => {
    for (const variable of API_ENV.filter((variable) => variable.setBy !== 'operator')) expect(variable.requiredInProduction, variable.name).toBe(false);
    const names = API_ENV.map((variable) => variable.name);
    expect(new Set(names).size, 'each variable is listed once').toBe(names.length);
  });
});

describe('the API process (startup-check.ts)', () => {
  const run = (env: Record<string, string>) =>
    spawnSync(`${API_ROOT}node_modules/.bin/tsx`, ['src/common/config/startup-check.ts'], {
      cwd: API_ROOT,
      env: { PATH: process.env.PATH ?? '', ...env },
      encoding: 'utf8',
      timeout: 30_000,
    });

  it('exits with 1 under NODE_ENV=production, naming every missing variable', () => {
    const result = run({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40) });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('DATABASE_URL is missing');
    expect(result.stderr).toContain('WHATSAPP_ACCESS_TOKEN is missing');
    expect(result.stderr).not.toContain('JWT_SECRET');
  });

  it('goes on when every required variable is present', () => {
    const result = run(productionExample());
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('runs before any other module of main.ts', () => {
    const imports = readFileSync(`${API_ROOT}src/main.ts`, 'utf8').match(/^import .*$/gm) ?? [];
    expect(imports[0]).toBe("import './common/config/startup-check.js';");
  });
});
