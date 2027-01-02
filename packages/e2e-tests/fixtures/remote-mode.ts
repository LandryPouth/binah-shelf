/**
 * Remote mode (story 13-07): the journeys against a hosted preview, switched on by `E2E_REMOTE=1`
 * only. No server is started and the remote database is never migrated, seeded or reset; the
 * journeys write accounts, orders and one shop application to it, so the database must be named in
 * `E2E_DB_HOSTS` and must not be production, nor may the site or the API. Pure functions: every refusal comes before a
 * connection, and never prints a URL (it holds the password). Without the switch, only the local
 * `binah_e2e` is accepted (e2e-env.ts).
 */
import { connectionHost, databaseEndpoint, productionDatabaseHost } from "../../../apps/api/src/common/config/database-host";
import { assertE2eDatabase, e2eDatabaseRefusal } from "./e2e-env";

export interface RemoteTarget {
  /** Origin of the site, without a final « / ». */
  web: string;
  /** Origin of the API. */
  api: string;
  databaseUrl: string;
  /** `PRODUCTION_DB_HOST` as read, handed to the dev script that marks an order paid. */
  productionHost: string;
}

/** Set by the global setup once the preview has accepted the run: the global teardown cleans up only then. */
export const PREPARED = "E2E_REMOTE_PREPARED";

/** render.yaml's production service; the site's address, and any other, are named by `PRODUCTION_WEB_URL`, `PRODUCTION_API_URL`. */
const PRODUCTION_ORIGINS = ["https://binah-api.onrender.com"];

/**
 * One key per database endpoint. Neon names it by the host's first label: `ep-x.c-2.region…`,
 * `ep-x.region…` and their `-pooler` spellings are one.
 */
function endpointKey(host: string): string {
  const endpoint = databaseEndpoint(host);
  return endpoint.endsWith(".neon.tech") ? `neon:${endpoint.slice(0, endpoint.indexOf("."))}` : endpoint;
}

/** The database a connection string names, as endpoint and name: never its user, password or parameters. */
export function databaseIdentity(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  return `${endpointKey(url.hostname)}/${decodeURIComponent(url.pathname.slice(1))}`;
}

export const isRemoteMode = (env: NodeJS.ProcessEnv = process.env): boolean => env.E2E_REMOTE === "1";

function refuse(reason: string): never {
  throw new Error(`Suite E2E refusée (mode distant) : ${reason}`);
}

/** An `https://` origin and nothing else: accounts, passwords and cookies travel to it. */
function origin(env: NodeJS.ProcessEnv, name: "E2E_WEB_URL" | "E2E_API_URL"): string {
  let url: URL | null = null;
  try {
    url = new URL(env[name] ?? "");
  } catch {
    url = null;
  }
  if (!url || url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    refuse(`${name} doit être une adresse https sans chemin ni identifiants.`);
  }
  return url.origin;
}

/** Refuses an origin that is production's, whatever the allow-list says about the database. */
function notProduction(env: NodeJS.ProcessEnv, ...targets: string[]): void {
  const named = (["PRODUCTION_WEB_URL", "PRODUCTION_API_URL"] as const).flatMap((name) => {
    if (!env[name]) return [];
    try {
      return [new URL(env[name]).origin];
    } catch {
      return refuse(`${name} est illisible.`);
    }
  });
  const bare = (origin: string) => origin.replace(/\.(?=$|:)/, "");
  const production = new Set([...PRODUCTION_ORIGINS, ...named].map(bare));
  if (targets.some((target) => production.has(bare(target)))) refuse("E2E_WEB_URL ou E2E_API_URL est une adresse de production.");
}

/** What the remote mode runs against, or throws with the reason. Reads the environment only, never a `.env` file. */
export function remoteTarget(env: NodeJS.ProcessEnv = process.env): RemoteTarget {
  if (!isRemoteMode(env)) refuse("E2E_REMOTE=1 n’est pas posé.");
  if (env.E2E_WEB === "production") refuse("E2E_WEB=production lit un build local : la suite CSP ne tourne qu’en local.");

  const production = productionDatabaseHost(env.PRODUCTION_DB_HOST);
  if (!production) refuse("PRODUCTION_DB_HOST est absent ou illisible, la production ne se distingue pas.");

  const databaseUrl = env.DATABASE_URL ?? "";
  const host = /^postgres(ql)?:\/\//.test(databaseUrl) ? connectionHost(databaseUrl) : null;
  if (!host) refuse("DATABASE_URL est absente, illisible, ou nomme son hôte par ?host=.");
  // Neon reads the endpoint from `options` before the host: the host checked here would not be the one reached.
  if ([...new URL(databaseUrl).searchParams.keys()].some((name) => name.toLowerCase() === "options")) {
    refuse("DATABASE_URL porte un paramètre « options », qui peut mener ailleurs que son hôte.");
  }
  if (endpointKey(host) === endpointKey(production)) refuse("DATABASE_URL mène à la base de production (PRODUCTION_DB_HOST).");

  const allowed = (env.E2E_DB_HOSTS ?? "").split(",").map((entry) => entry.trim()).filter(Boolean).map(productionDatabaseHost);
  if (allowed.length === 0 || allowed.some((entry) => !entry)) refuse("E2E_DB_HOSTS doit lister les hôtes de base autorisés.");
  if (!allowed.some((entry) => endpointKey(host) === endpointKey(entry!))) refuse("l’hôte de DATABASE_URL n’est pas dans E2E_DB_HOSTS.");

  const web = origin(env, "E2E_WEB_URL");
  const api = origin(env, "E2E_API_URL");
  notProduction(env, web, api);
  return { web, api, databaseUrl, productionHost: production };
}

/** The database the journeys write to: the allow-listed preview in remote mode, else the local `binah_e2e`. */
export function journeyDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return isRemoteMode(env) ? remoteTarget(env).databaseUrl : assertE2eDatabase(env);
}

/** Why the suite must not connect to `url`, or null. */
export function databaseRefusal(url: string | undefined, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!isRemoteMode(env)) return e2eDatabaseRefusal(url);
  return url === remoteTarget(env).databaseUrl ? null : "Suite E2E refusée (mode distant) : cette base n’est pas celle de DATABASE_URL.";
}

/**
 * Whether the API reads the database the suite is about to write to: every copy it names exists
 * there. Asked before the first write, so an API connected elsewhere never gets an account.
 */
export function readsSameDatabase(apiListingIds: string[], databaseListingIds: string[]): boolean {
  const known = new Set(databaseListingIds);
  return apiListingIds.length > 0 && apiListingIds.every((id) => known.has(id));
}
