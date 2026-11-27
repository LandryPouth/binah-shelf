import createClient from 'openapi-fetch';
import type { components, paths } from './schema.ts';

export type { components, paths } from './schema.ts';
export type BookPage = components['schemas']['BookPageDto'];
export type BookCondition = components['schemas']['BookCondition'];
/** The one error shape of the API: `{ error: { code, message, details?, requestId } }`. */
export type ApiErrorBody = components['schemas']['ApiErrorDto'];

/** A typed client of the Binah Shelf API, generated from `apps/api/openapi.json`. */
export function createApiClient(baseUrl: string, init?: { fetch?: typeof fetch }) {
  return createClient<paths>({ baseUrl, ...init });
}

export type ApiClient = ReturnType<typeof createApiClient>;
