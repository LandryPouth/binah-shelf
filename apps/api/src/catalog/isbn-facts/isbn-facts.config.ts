import { OPEN_LIBRARY_BUDGET } from '../../common/open-library/open-library-budget.js';
import { openDataIdentity } from '../../common/open-library/open-library-identity.js';
import { noNetwork } from '../title-links/title-link-source.js';
import type { BookFactsSource } from './book-facts-source.js';
import { OpenLibraryFacts } from './open-library-facts.js';

/**
 * The facts source of this environment (story 15-07): Open Library, on the process's one budget
 * (shared with the covers and the title links), identified by `OPEN_LIBRARY_CONTACT`; unset, it is
 * not configured and nothing is ever sent. In tests no request leaves (`noNetwork`).
 */
export function createBookFactsSource(env: NodeJS.ProcessEnv = process.env): BookFactsSource {
  return new OpenLibraryFacts(openDataIdentity(env), OPEN_LIBRARY_BUDGET, env.NODE_ENV === 'test' ? noNetwork : fetch);
}
