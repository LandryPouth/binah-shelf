/**
 * Before Playwright starts any server (`pnpm --filter @binah/e2e-tests test:e2e`, story 14-07):
 *   1. refuses a database that is not the local `binah_e2e` (host guard), before any write;
 *   2. creates `binah_e2e` when the server has none (never drops it);
 *   3. applies the migrations, then the seed (both idempotent).
 *
 * Nothing is reset: the journeys make their own rows (a new order, a new application) and the
 * global setup tops the shared ones up, so the database is reused from run to run. In CI it is a
 * fresh service each night anyway.
 */
import { execFileSync } from "node:child_process";
import pg from "pg";
import { API_DIR, assertE2eDatabase, E2E_DB_NAME } from "./e2e-env";
import { isRemoteMode } from "./remote-mode";

async function ensureDatabase(url: string): Promise<void> {
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const db = new pg.Client({ connectionString: admin.toString() });
  await db.connect();
  try {
    const found = await db.query("SELECT 1 FROM pg_database WHERE datname = $1", [E2E_DB_NAME]);
    if (found.rowCount === 0) {
      await db.query(`CREATE DATABASE "${E2E_DB_NAME}"`);
      process.stdout.write(`e2e: base « ${E2E_DB_NAME} » créée\n`);
    }
  } finally {
    await db.end();
  }
}

function prisma(args: string[], url: string): void {
  execFileSync("pnpm", ["exec", "prisma", ...args], {
    cwd: API_DIR,
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
  });
}

async function main(): Promise<void> {
  if (isRemoteMode()) {
    throw new Error("e2e: en mode distant, la base n’est ni migrée ni seedée par la suite (lancer test:e2e:preview).");
  }
  const url = assertE2eDatabase();
  await ensureDatabase(url);
  prisma(["migrate", "deploy"], url);
  prisma(["db", "seed"], url);
  process.stdout.write(`e2e: base « ${E2E_DB_NAME} » prête (migrations et seed)\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
