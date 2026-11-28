import { type ApiClient, createApiClient } from "@binah/openapi-client";
import { cookies, headers } from "next/headers";
import { apiUrl } from "./api-url";
import { CLIENT_IP_HEADER, EDGE_PROOF_HEADER, edgeHeaders } from "./edge";

/** Server-side client of the Binah Shelf API, for public data. */
export const api = createApiClient(apiUrl());

/**
 * A server-side client that speaks for the visitor: it forwards their cookies, so the
 * API sees their session. Never pass its answers' cookies or tokens to the page.
 */
export async function visitorApi(): Promise<ApiClient> {
  const cookie = (await cookies()).toString();
  const named = edgeHeaders(await headers());
  const forwarded: Record<string, string> = {};
  if (cookie) forwarded.cookie = cookie;
  for (const name of [CLIENT_IP_HEADER, EDGE_PROOF_HEADER]) {
    const value = named.get(name);
    if (value) forwarded[name] = value;
  }
  return createApiClient(apiUrl(), { headers: forwarded });
}
