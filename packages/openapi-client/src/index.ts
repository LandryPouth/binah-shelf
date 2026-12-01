import createClient from 'openapi-fetch';
import type { components, paths } from './schema.ts';

export type { components, paths } from './schema.ts';
export type BookPage = components['schemas']['BookPageDto'];
export type BookCondition = components['schemas']['BookCondition'];
/** A page of `GET /v1/search`: copies in stock, one item per listing. */
export type SearchResults = components['schemas']['SearchResultsDto'];
export type SearchItem = components['schemas']['SearchItemDto'];
export type SearchFacets = components['schemas']['SearchFacetsDto'];
export type SearchFacetCount = components['schemas']['SearchFacetCountDto'];
export type SearchFacetStore = components['schemas']['SearchFacetStoreDto'];
export type SuggestResults = components['schemas']['SuggestResultsDto'];
/** `GET /v1/shelf`: the signed-in reader's kept copies (story 06-06), sold out or not. */
export type Shelf = components['schemas']['ShelfDto'];
export type ShelfCopy = components['schemas']['ListingCopyDto'];
/** `GET /v1/home`: the public home's shelf, arrivals, example copy and shops. */
export type HomeData = components['schemas']['HomeDto'];
export type HomeBook = components['schemas']['HomeBookDto'];
export type HomeStore = components['schemas']['HomeStoreDto'];
/** The signed-in user (`/v1/auth/me`, sign-up, sign-in). */
export type SessionUser = components['schemas']['SessionUserDto'];
/** The one error shape of the API: `{ error: { code, message, details?, requestId } }`. */
export type ApiErrorBody = components['schemas']['ApiErrorDto'];

/** A typed client of the Binah Shelf API, generated from `apps/api/openapi.json`. */
export function createApiClient(baseUrl: string, init?: { fetch?: typeof fetch; headers?: Record<string, string> }) {
  return createClient<paths>({ baseUrl, ...init });
}

export type ApiClient = ReturnType<typeof createApiClient>;
