/**
 * The browser journeys' own database (story 14-07): always `binah_e2e`, on the same local server
 * as the dev database. Never `binah` (dev) nor `binah_test` (the Jest suites, under their lock):
 * the two suites can run at once without touching each other's rows.
 *
 * The URL is resolved like Prisma and Node's `--env-file` do: the real environment first, then
 * `apps/api/.env`. The API server the suite starts receives the derived URL in its environment,
 * which `--env-file-if-exists` never overrides.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyDbUrlHost } from "./host-guard";

export const E2E_DB_NAME = "binah_e2e";

export const API_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "apps", "api");
const API_ENV = join(API_DIR, ".env");

/** `DATABASE_URL` from `env`, else from the API's `.env` file. */
export function resolveDbUrl(env: NodeJS.ProcessEnv = process.env, envFile = API_ENV): string | undefined {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  let raw = "";
  try {
    raw = readFileSync(envFile, "utf8");
  } catch {
    return undefined;
  }
  for (const line of raw.split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1 || t.slice(0, eq).trim() !== "DATABASE_URL") continue;
    let value = t.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    return value;
  }
  return undefined;
}

/** The same server, database `binah_e2e`, whatever database `url` names. */
export function e2eDatabaseUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    parsed.pathname = `/${E2E_DB_NAME}`;
    return parsed.toString();
  } catch {
    return url;
  }
}

/**
 * Why the suite must not write to `url`, or null: a host that is not local (checked first), or a
 * database other than `binah_e2e`. The message names the host and database, never the URL.
 */
export function e2eDatabaseRefusal(url: string | undefined): string | null {
  const { local, hostname, error } = classifyDbUrlHost(url);
  if (!local) {
    return (
      `Suite E2E refusée : la base cible « ${hostname ?? error ?? "inconnue"} » (hôte non local). ` +
      `Les parcours écrivent des comptes et des commandes : jamais sur une base hébergée.`
    );
  }
  const name = new URL(url!).pathname.replace(/^\//, "");
  if (name !== E2E_DB_NAME) {
    return `Suite E2E refusée : la base « ${name} » n’est pas « ${E2E_DB_NAME} » (binah et binah_test ne servent jamais aux parcours).`;
  }
  return null;
}

/** The suite's database URL, or throws with the refusal before anything is written. */
export function assertE2eDatabase(env: NodeJS.ProcessEnv = process.env): string {
  const url = e2eDatabaseUrl(resolveDbUrl(env));
  const refusal = e2eDatabaseRefusal(url);
  if (refusal) throw new Error(refusal);
  return url!;
}
