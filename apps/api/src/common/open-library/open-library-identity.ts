import { readFileSync } from 'node:fs';

/** An address Open Library can write to: no space, no parenthesis (it sits in the User-Agent's comment). */
const CONTACT = /^[^\s@()]{1,64}@[^\s@()]{1,190}\.[^\s@()]{2,}$/;

/** The API's version, for the User-Agent (`apps/api/package.json`, from `src` and from `dist` alike). */
function apiVersion(): string {
  try {
    const version = (JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version?: unknown }).version;
    return typeof version === 'string' && /^[0-9A-Za-z.+-]{1,32}$/.test(version) ? version : '0';
  } catch {
    return '0';
  }
}

/** Who asks the open sources: `contact` null when `OPEN_LIBRARY_CONTACT` is unset (nothing is ever sent). */
export type OpenDataIdentity = { contact: string | null; version: string };

/**
 * The identity sent to Open Library (stories 15-01 and 15-05) and Wikidata (15-05), as they ask:
 * `BinahShelf/<version> (+<OPEN_LIBRARY_CONTACT>)`. Unset: not configured. Malformed: a typo, the
 * API refuses to start (the message names the variable, never its value).
 */
export function openDataIdentity(env: NodeJS.ProcessEnv = process.env): OpenDataIdentity {
  const contact = env.OPEN_LIBRARY_CONTACT?.trim() ?? '';
  if (contact && !CONTACT.test(contact)) throw new Error('OPEN_LIBRARY_CONTACT must be an email address (sent to Open Library in the User-Agent)');
  return { contact: contact || null, version: apiVersion() };
}

/** The User-Agent of a configured identity. */
export const userAgentOf = (identity: { contact: string | null; version: string }): string => `BinahShelf/${identity.version} (+${identity.contact})`;
