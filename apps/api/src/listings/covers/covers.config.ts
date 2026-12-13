import { readFileSync } from 'node:fs';
import { noNetwork } from '../../common/images/cloudinary-client.js';
import { OpenLibraryCovers } from './open-library-covers.js';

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

/**
 * The covers' source of this environment (story 15-01): Open Library, identified by
 * `OPEN_LIBRARY_CONTACT` (the owner's address, 13/12). Unset: not configured, every lookup
 * answers « no cover » and nothing is sent. Malformed: a typo, the API refuses to start (the
 * message names the variable, never its value). In tests no request ever leaves (`noNetwork`):
 * a test that needs covers replaces `CoverSource` with a fake.
 */
export function createCoverSource(env: NodeJS.ProcessEnv = process.env): OpenLibraryCovers {
  const contact = env.OPEN_LIBRARY_CONTACT?.trim() ?? '';
  if (contact && !CONTACT.test(contact)) throw new Error('OPEN_LIBRARY_CONTACT must be an email address (sent to Open Library in the User-Agent)');
  return new OpenLibraryCovers({ contact: contact || null, version: apiVersion() }, env.NODE_ENV === 'test' ? noNetwork : fetch);
}
