import { type ApiClient, createApiClient } from "@binah/openapi-client";
import { cookies } from "next/headers";
import { apiUrl } from "./api-url";

/** Server-side client of the Binah Shelf API, for public data. */
export const api = createApiClient(apiUrl());

/**
 * A server-side client that speaks for the visitor: it forwards their cookies, so the
 * API sees their session. Never pass its answers' cookies or tokens to the page.
 */
export async function visitorApi(): Promise<ApiClient> {
  const cookie = (await cookies()).toString();
  return createApiClient(apiUrl(), cookie ? { headers: { cookie } } : undefined);
}
