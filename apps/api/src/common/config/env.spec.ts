import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ALL_OR_NONE, API_ENV, previewProblems, productionProblems, startupRefusal } from './env.js';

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

  it('refuses a web origin over plain http in production (story 13-02)', () => {
    for (const FRONTEND_URL of ['http://binah.cm', 'https://binah.cm, http://www.binah.cm'])
      expect(startupRefusal({ ...productionExample(), FRONTEND_URL }) ?? '', FRONTEND_URL).toContain('FRONTEND_URL must be a https: URL');
    expect(startupRefusal({ ...productionExample(), FRONTEND_URL: 'https://binah.cm, https://www.binah.cm' })).toBeNull();
  });

  // Review round 1, P2: render.yaml sets TRANSLATION_PROVIDER=deepl; an empty key threw after the check.
  it('requires DEEPL_API_KEY when TRANSLATION_PROVIDER is deepl', () => {
    expect(productionProblems({ ...productionExample(), TRANSLATION_PROVIDER: 'deepl' })).toEqual(['DEEPL_API_KEY is missing (TRANSLATION_PROVIDER is deepl)']);
    expect(productionProblems({ ...productionExample(), TRANSLATION_PROVIDER: 'deepl', DEEPL_API_KEY: 'k' })).toEqual([]);
  });

  // Story 08-14: a stopped payout is told through Sentry only.
  it('requires SENTRY_DSN when MONEY_OUT is on', () => {
    expect(productionProblems({ ...productionExample(), MONEY_OUT: 'on', SENTRY_DSN: '' })).toEqual(['SENTRY_DSN is missing (MONEY_OUT is on)']);
    expect(productionProblems({ ...productionExample(), MONEY_OUT: 'on', SENTRY_DSN: 'https://key@example.ingest.sentry.io/1' })).toEqual([]);
    expect(productionProblems({ ...productionExample(), MONEY_OUT: 'off', SENTRY_DSN: '' })).toEqual([]);
  });

  it('names every missing member of a half-filled all-or-none set', () => {
    for (const group of ALL_OR_NONE) {
      const [first, ...others] = group;
      const problems = productionProblems({ ...productionExample(), [first!]: 'set' });
      expect(problems, first).toEqual(others.map((name) => `${name} is missing (set together with ${first}, or none of them)`));
      expect(productionProblems({ ...productionExample(), ...Object.fromEntries(group.map((name) => [name, 'set'])) }), first).toEqual([]);
    }
    expect(ALL_OR_NONE.find((group) => group.includes('WHATSAPP_TEMPLATE_ORDER_READY'))).toHaveLength(10);
  });

  // Story 08-01: production never pays through the simulated provider.
  it('refuses PAYMENT_PROVIDER=simulated in production, naming it, and accepts mmgate', () => {
    expect(productionProblems({ ...productionExample(), PAYMENT_PROVIDER: 'simulated' })).toEqual([
      'PAYMENT_PROVIDER is refused (simulated is for development and tests only: production pays through MMGate)',
    ]);
    expect(productionProblems({ ...productionExample(), PAYMENT_PROVIDER: 'mmgate' })).toEqual([]);
    expect(productionProblems({ NODE_ENV: 'test', PAYMENT_PROVIDER: 'simulated' })).toEqual([]);
  });

  it('checks nothing conditional in development and tests', () => {
    expect(productionProblems({ NODE_ENV: 'development', TRANSLATION_PROVIDER: 'deepl', GOOGLE_CLIENT_ID: 'x' })).toEqual([]);
  });

  it('marks every secret of the list, and requires none of the tools-only variables', () => {
    for (const variable of API_ENV.filter((variable) => variable.setBy !== 'operator')) expect(variable.requiredInProduction, variable.name).toBe(false);
    const names = API_ENV.map((variable) => variable.name);
    expect(new Set(names).size, 'each variable is listed once').toBe(names.length);
  });
});

// Review round 1: the preview runs in development mode, on a public address, migrating at start.
describe('the preview start-up check (SENTRY_ENVIRONMENT=preview)', () => {
  const preview = {
    NODE_ENV: 'development',
    SENTRY_ENVIRONMENT: 'preview',
    FRONTEND_URL: 'https://binah-preview.vercel.app',
    PRODUCTION_DB_HOST: 'ep-prod-123.eu-central-1.aws.neon.tech',
    DATABASE_URL: 'postgresql://u:p@ep-preview-456-pooler.eu-central-1.aws.neon.tech/binah?sslmode=require',
  };

  it('lets a preview on its own database start', () => {
    expect(previewProblems(preview)).toEqual([]);
    expect(startupRefusal(preview)).toBeNull();
  });

  it('refuses a site address over plain http: the preview is on a public address (story 13-02)', () => {
    expect(previewProblems({ ...preview, FRONTEND_URL: 'http://binah-preview.vercel.app' })).toEqual(['FRONTEND_URL must be a https: URL']);
  });

  it('refuses the production database, in its direct or pooled spelling', () => {
    for (const host of ['ep-prod-123.eu-central-1.aws.neon.tech', 'ep-prod-123-pooler.eu-central-1.aws.neon.tech']) {
      const refusal = startupRefusal({ ...preview, DATABASE_URL: `postgresql://u:hunter2@${host}/binah` }) ?? '';
      expect(refusal, host).toMatch(/refuses to start as the preview/);
      expect(refusal, host).toContain('DATABASE_URL is the production database');
      expect(refusal).not.toContain('hunter2');
    }
  });

  it('refuses production pasted as host:port, a whole URL or https, and a malformed PRODUCTION_DB_HOST (review round 2)', () => {
    const host = 'ep-prod-123.eu-central-1.aws.neon.tech';
    for (const written of [`${host}:5432`, `postgresql://u:p@${host}/binah`, `https://${host}`])
      expect(previewProblems({ ...preview, PRODUCTION_DB_HOST: written, DATABASE_URL: `postgresql://u:p@${host.replace('ep-prod-123', 'ep-prod-123-pooler')}/binah` }), written).toContain(
        'DATABASE_URL is the production database (PRODUCTION_DB_HOST): the preview never runs on it',
      );
    expect(previewProblems({ ...preview, PRODUCTION_DB_HOST: 'ep prod' })).toEqual([
      'PRODUCTION_DB_HOST is not a hostname (write it as ep-xxx.region.aws.neon.tech, or paste the whole connection string)',
    ]);
  });

  it('names a missing site address, production host or database, and a dev-routes flag', () => {
    const { FRONTEND_URL: _f, PRODUCTION_DB_HOST: _p, DATABASE_URL: _d, ...bare } = preview;
    expect(previewProblems({ ...bare, BINAH_DEV_ROUTES: '1' })).toEqual([
      "FRONTEND_URL is missing (the preview site's address)",
      'PRODUCTION_DB_HOST is missing (the preview must know which database it may never migrate)',
      'DATABASE_URL is missing',
      'BINAH_DEV_ROUTES is set: the dev routes never open on a public address',
    ]);
    expect(previewProblems({ ...preview, DATABASE_URL: 'postgresql://u:p@localhost/binah?host=ep-prod-123.eu-central-1.aws.neon.tech' })).toEqual([
      'DATABASE_URL does not name its host in the URL',
    ]);
  });

  it('does nothing outside the preview', () => {
    expect(previewProblems({ ...preview, SENTRY_ENVIRONMENT: 'production', DATABASE_URL: 'postgresql://u:p@ep-prod-123.eu-central-1.aws.neon.tech/binah' })).toEqual([]);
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

  it('exits with 1 as the preview on the production database (the preview runs it before migrating)', () => {
    const result = run({
      NODE_ENV: 'development',
      SENTRY_ENVIRONMENT: 'preview',
      FRONTEND_URL: 'https://binah-preview.vercel.app',
      PRODUCTION_DB_HOST: 'ep-prod-123.eu-central-1.aws.neon.tech',
      DATABASE_URL: 'postgresql://u:p@ep-prod-123-pooler.eu-central-1.aws.neon.tech/binah',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('DATABASE_URL is the production database');
  });

  it('runs before any other module of main.ts', () => {
    const imports = readFileSync(`${API_ROOT}src/main.ts`, 'utf8').match(/^import .*$/gm) ?? [];
    expect(imports[0]).toBe("import './common/config/startup-check.js';");
  });
});
