import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// @ts-expect-error -- a plain ES module of the repository's scripts, without type declarations.
import { unlisted } from '../../../../../scripts/env-reads.mjs';
import { API_ENV } from './env.js';

const REPO_ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));
const read = (path: string) => readFileSync(`${REPO_ROOT}${path}`, 'utf8');
const names = (filter: (variable: (typeof API_ENV)[number]) => boolean = () => true) => API_ENV.filter(filter).map((variable) => variable.name);

/** The variables a dotenv-style file names, set or commented out (`# NAME=`). */
const namedIn = (text: string) => new Set([...text.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1] ?? ""));

/** Each `- key:` entry of a render.yaml service, with what follows it until the next one. */
function renderServices(text: string) {
  return text
    .split(/^ {2}- type: /m)
    .slice(1)
    .map((block) => ({
      name: /^ {4}name: (\S+)/m.exec(block)?.[1] ?? '',
      block,
      envVars: block
        .split(/^ {6}- key: /m)
        .slice(1)
        .map((entry) => ({ key: (entry.split('\n')[0] ?? '').trim(), body: entry.split('\n').slice(1).join('\n') })),
    }));
}

describe('the list of API variables (story 13-01)', () => {
  it('names every variable the API code reads', () => {
    // A failure names each variable and the files reading it: add it to API_ENV (env.ts).
    expect(unlisted(`${REPO_ROOT}apps/api/src`, names())).toEqual([]);
  });

  it('matches apps/api/.env.example, both ways', () => {
    const example = namedIn(read('apps/api/.env.example'));
    expect(names((variable) => variable.setBy === 'operator').filter((name) => !example.has(name)), 'listed but missing from .env.example').toEqual([]);
    expect([...example].filter((name) => !names().includes(name)), 'in .env.example but not listed').toEqual([]);
  });

  it('lists each API variable once in docs/deployment.md, with its service', () => {
    const doc = read('docs/deployment.md');
    for (const name of names()) {
      const rows = doc.split('\n').filter((line) => line.startsWith(`| \`${name}\` |`));
      expect(rows.length, `${name} rows in docs/deployment.md`).toBe(1);
      expect(rows[0], name).toMatch(/\| API( \+ Web)? \|/);
    }
    for (const section of ['## Premier déploiement', '## Une migration', '## Revenir en arrière', '## Changer un secret'])
      expect(doc, section).toContain(section);
  });
});

describe('render.yaml (story 13-01)', () => {
  const services = renderServices(read('render.yaml'));
  const production = services.find((service) => service.name === 'binah-api');
  const preview = services.find((service) => service.name === 'binah-api-preview');

  // Story 13-05: the preview's check stays shallow so it never wakes its free database.
  it('has a production service checked with its database and a preview checked without it', () => {
    expect(production?.block).toMatch(/^ {4}healthCheckPath: \/v1\/health\?deep=1$/m);
    expect(preview?.block).toMatch(/^ {4}healthCheckPath: \/v1\/health$/m);
  });

  // Story 13-05: stacks sent to Sentry name the TypeScript lines.
  it('starts the built API with its source maps read', () => {
    expect(JSON.parse(read('apps/api/package.json')).scripts['start:prod']).toBe('node --enable-source-maps dist/main.js');
  });

  it('migrates production with `prisma migrate deploy` before the deploy, never `migrate dev` or `reset`', () => {
    expect(production?.block).toMatch(/^ {4}preDeployCommand: node apps\/api\/dist\/common\/config\/startup-check\.js && pnpm --filter @binah\/api exec prisma migrate deploy$/m);
    const commands = read('render.yaml').split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');
    expect(commands).not.toMatch(/migrate (dev|reset)|db push|--accept-data-loss/);
  });

  // Review round 1, P2: the preview migrates at start; its check refuses the production database first.
  it('runs the preview start-up check before its migrations, and tells it where production lives', () => {
    expect(preview?.block).toMatch(/^ {4}startCommand: node apps\/api\/dist\/common\/config\/startup-check\.js && pnpm --filter @binah\/api exec prisma migrate deploy && /m);
    const keys = preview?.envVars.map((entry) => entry.key) ?? [];
    expect(keys).toContain('PRODUCTION_DB_HOST');
    expect(preview?.envVars.find((entry) => entry.key === 'SENTRY_ENVIRONMENT')?.body).toMatch(/value: preview/);
  });

  // Review round 1, P1: Render passes NODE_ENV=production to the build, and pnpm then skips devDependencies.
  it('installs the devDependencies the build and the migrations need, whatever NODE_ENV says', () => {
    for (const service of services) expect(service.block, service.name).toMatch(/^ {4}buildCommand: corepack enable && pnpm install --frozen-lockfile --prod=false && /m);
  });

  // Review round 1, P1: the preview's dev mode is on a public address.
  it('never opens the dev routes, and gives the preview its own keys instead of the committed development ones', () => {
    for (const service of services) expect(service.envVars.map((entry) => entry.key), service.name).not.toContain('BINAH_DEV_ROUTES');
    for (const key of ['SECOND_FACTOR_KEY', 'PHONE_CODE_PEPPER', 'HANDOVER_CODE_SECRET'])
      expect(preview?.envVars.find((entry) => entry.key === key)?.body, key).toMatch(/^\s+generateValue: true\s*$/);
  });

  it('never deploys production on its own, and points the preview at develop', () => {
    expect(production?.block).toMatch(/^ {4}branch: main$/m);
    expect(production?.block).toMatch(/^ {4}autoDeployTrigger: "off"$/m);
    expect(preview?.block).toMatch(/^ {4}branch: develop$/m);
  });

  it('holds no secret value: every secret is typed in Render, or generated by it', () => {
    const secrets = new Set(names((variable) => variable.secret));
    for (const service of services)
      for (const { key, body } of service.envVars) {
        expect(names(), `${key} (${service.name}) is in API_ENV`).toContain(key);
        if (secrets.has(key)) expect(body, `${key} (${service.name})`).toMatch(/^\s+(sync: false|generateValue: true)\s*$/);
      }
  });

  it('gives production every variable a production start requires', () => {
    const keys = production?.envVars.map((entry) => entry.key) ?? [];
    expect(names((variable) => variable.requiredInProduction).filter((name) => !keys.includes(name))).toEqual([]);
  });
});
