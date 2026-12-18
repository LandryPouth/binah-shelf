import { MALFORMED_PRODUCTION_DB_HOST, productionDatabaseHost, sameDatabaseEndpoint } from './config/database-host.js';

/** Hosts a development script may write to without being told: this machine, or the dev compose service. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'postgres', 'db', 'binah-postgres', 'host.docker.internal']);

/** The opt-in that lets a development script reach a database elsewhere (a staging copy, never production). */
export const REMOTE_DB_OPT_IN = 'BINAH_DEV_SCRIPT_ALLOW_REMOTE_DB';

/**
 * Why the development script `script` must not run with `env`, or `null` when it may. Refused:
 * `NODE_ENV=production`, and a `DATABASE_URL` whose host is not local unless `REMOTE_DB_OPT_IN=1`
 * (review 07-06 P3: `--env-file-if-exists` keeps a variable already exported, so a shell holding a
 * production `DATABASE_URL` with `NODE_ENV=development` would otherwise write to it). An unreadable
 * URL is refused too. No `DATABASE_URL`: nothing to reach, the client fails on its own. A remote
 * database also needs `PRODUCTION_DB_HOST` set and different from it, direct or pooled spelling
 * (story 13-01 review round 1): the opt-in alone never reaches production.
 */
export function devScriptRefusal(script: string, env: NodeJS.ProcessEnv): string | null {
  if (env.NODE_ENV === 'production') return `Refused: NODE_ENV is production. ${script} is a development script; nothing was changed.`;
  const production = productionDatabaseHost(env.PRODUCTION_DB_HOST);
  if (production === null) return `Refused: ${MALFORMED_PRODUCTION_DB_HOST}. ${script} is a development script; nothing was changed.`;
  const url = env.DATABASE_URL;
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return `Refused: DATABASE_URL cannot be read. ${script} is a development script; nothing was changed.`;
  }
  if (LOCAL_HOSTS.has(host)) return null;
  if (env[REMOTE_DB_OPT_IN] === '1') {
    if (!production) return `Refused: DATABASE_URL points to ${host} and PRODUCTION_DB_HOST is unset, so production cannot be told apart. ${script} is a development script; nothing was changed.`;
    if (sameDatabaseEndpoint(host, production)) return `Refused: DATABASE_URL points to the production database (PRODUCTION_DB_HOST). ${script} is a development script; nothing was changed.`;
    return null;
  }
  return `Refused: DATABASE_URL points to ${host}, not a local database. ${script} is a development script; nothing was changed (set ${REMOTE_DB_OPT_IN}=1 for a non-production copy).`;
}
