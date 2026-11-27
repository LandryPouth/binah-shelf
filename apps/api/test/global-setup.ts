import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from './test-database-url.js';

const API_DIR = fileURLToPath(new URL('..', import.meta.url));

function run(command: string, args: string[], env: NodeJS.ProcessEnv): void {
  const r = spawnSync(command, args, { cwd: API_DIR, env, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (exit ${r.status})`);
}

/** Creates the local test database if needed, applies every migration and seeds it. */
export default async function setup(): Promise<void> {
  const url = testDatabaseUrl();
  const env = { ...process.env, DATABASE_URL: url };
  run(process.execPath, ['../../scripts/db-guard.mjs'], env);

  const target = new URL(url);
  const dbName = target.pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (exists.rowCount === 0) await client.query(`CREATE DATABASE "${dbName.replace(/"/g, '')}"`);
  } finally {
    await client.end();
  }

  run('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], env);
  run('pnpm', ['exec', 'prisma', 'db', 'seed'], env);
  process.env.DATABASE_URL = url;
}
