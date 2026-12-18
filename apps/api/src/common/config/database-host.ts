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
