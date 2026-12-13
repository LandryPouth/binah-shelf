/**
 * Never against a hosted database (story 14-07): the browser journeys write accounts, orders and
 * shops. The decision « local or not » is a pure function, tested without I/O.
 *
 * Local hosts: loopback, and the root `compose.yaml`'s service and container names. Keep this list
 * in step with `scripts/db-guard.mjs`. In CI the Postgres service answers on localhost.
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "postgres", "binah-postgres"]);

export function isLocalDbHost(hostname: string | null | undefined): boolean {
  if (!hostname) return false;
  // WHATWG keeps the brackets of an IPv6 host (`[::1]`): compare it bare.
  return LOCAL_HOSTS.has(hostname.replace(/^\[(.*)\]$/, "$1"));
}

export interface DbHostClassification {
  local: boolean;
  hostname: string | null;
  /** Set when the URL is missing or unreadable. Never the URL itself: it holds the password. */
  error?: string;
}

/** Classifies the host of a database URL; never throws, the caller words the refusal. */
export function classifyDbUrlHost(url: string | undefined): DbHostClassification {
  if (!url) return { local: false, hostname: null, error: "DATABASE_URL introuvable (env ou apps/api/.env)" };
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { local: false, hostname: null, error: "DATABASE_URL illisible" };
  }
  // libpq and node-postgres let `?host=` override the URL's host: refused outright, as the seed does.
  for (const name of parsed.searchParams.keys()) {
    if (["host", "hostaddr"].includes(name.toLowerCase())) {
      return { local: false, hostname: parsed.hostname, error: `DATABASE_URL sets the host through ?${name}=` };
    }
  }
  return { local: isLocalDbHost(parsed.hostname), hostname: parsed.hostname };
}
