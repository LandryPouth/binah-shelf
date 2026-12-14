import { noNetwork } from '../../common/images/cloudinary-client.js';
import { openDataIdentity } from '../../common/open-library/open-library-identity.js';
import { OpenLibraryCovers } from './open-library-covers.js';

/**
 * The covers' source of this environment (story 15-01): Open Library, identified by
 * `OPEN_LIBRARY_CONTACT` (the owner's address, 13/12). Unset: not configured, every lookup
 * answers « no cover » and nothing is sent. Malformed: a typo, the API refuses to start (the
 * message names the variable, never its value). In tests no request ever leaves (`noNetwork`):
 * a test that needs covers replaces `CoverSource` with a fake.
 */
export function createCoverSource(env: NodeJS.ProcessEnv = process.env): OpenLibraryCovers {
  return new OpenLibraryCovers(openDataIdentity(env), env.NODE_ENV === 'test' ? noNetwork : fetch);
}
