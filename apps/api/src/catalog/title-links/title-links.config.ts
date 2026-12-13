import { OPEN_LIBRARY_BUDGET } from '../../common/open-library/open-library-budget.js';
import { openDataIdentity } from '../../common/open-library/open-library-identity.js';
import { OpenLibraryTitleLinks } from './open-library-title-links.js';
import { noNetwork, type TitleLinkSource } from './title-link-source.js';
import { WikidataTitleLinks } from './wikidata-title-links.js';

/**
 * The title sources of this environment (story 15-05), in the order the job asks them: Open
 * Library (the process's budget, shared with the covers), then Wikidata. Both identified by
 * `OPEN_LIBRARY_CONTACT`; unset, neither is configured and the job does nothing. In tests no
 * request ever leaves (`noNetwork`): a test that needs answers gives the adapters a played `fetch`.
 */
export function createTitleLinkSources(env: NodeJS.ProcessEnv = process.env): TitleLinkSource[] {
  const identity = openDataIdentity(env);
  const send = env.NODE_ENV === 'test' ? noNetwork : fetch;
  return [new OpenLibraryTitleLinks(identity, OPEN_LIBRARY_BUDGET, send), new WikidataTitleLinks(identity, send)];
}
