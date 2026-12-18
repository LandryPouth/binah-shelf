/*
 * One database host comparison for every guard that must never touch production (story 13-01,
 * review round 1): the seed, the development scripts and the preview's start. Neon serves one
 * endpoint on two hosts, `ep-x.region…` (direct) and `ep-x-pooler.region…` (pooled, Neon's
 * default connection string), so comparing hostnames as written lets the other spelling through.
 */

/** The endpoint a host names: lower case, without Neon's `-pooler` suffix on its first label. */
export function databaseEndpoint(host: string): string {
  const [first = '', ...rest] = host.trim().toLowerCase().replace(/\.$/, '').split('.');
  return [first.replace(/-pooler$/, ''), ...rest].join('.');
}

/** Whether two hosts reach the same database endpoint (direct or pooled spelling). */
export function sameDatabaseEndpoint(a: string, b: string): boolean {
  const left = databaseEndpoint(a);
  return left !== '' && left === databaseEndpoint(b);
}

/**
 * The host a PostgreSQL connection string connects to, or null when it cannot be read or names
 * its host through a `host=` / `hostaddr=` parameter (libpq and node-postgres let it override the
 * URL's host, so the URL's own host would be the wrong one to check).
 */
export function connectionHost(connectionString: string): string | null {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return null;
  }
  for (const name of url.searchParams.keys()) if (['host', 'hostaddr'].includes(name.toLowerCase())) return null;
  return url.hostname || null;
}

/**
 * `PRODUCTION_DB_HOST` read once for every guard (story 13-01, review round 2): `undefined` when
 * unset, the bare hostname when it is written as a host, `host:port` or a whole URL (the operator
 * may paste Neon's connection string), and `null` when it is none of these. A guard reads `null`
 * as a refusal, never as « no production host », so a malformed value can never turn it off.
 */
export function productionDatabaseHost(value: string | undefined): string | null | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  let host = raw;
  if (raw.includes('://')) {
    try {
      host = new URL(raw).hostname;
    } catch {
      return null;
    }
  } else host = raw.replace(/:\d+$/, '');
  return /^[a-z0-9.-]+$/i.test(host) && /[a-z0-9]/i.test(host) ? host.toLowerCase() : null;
}

/** The refusal every guard gives for a `PRODUCTION_DB_HOST` it cannot read. */
export const MALFORMED_PRODUCTION_DB_HOST =
  'PRODUCTION_DB_HOST is not a hostname (write it as ep-xxx.region.aws.neon.tech, or paste the whole connection string)';
