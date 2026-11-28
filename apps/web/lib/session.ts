import type { ApiClient, SessionUser } from "@binah/openapi-client";
import { cache } from "react";
import { visitorApi } from "./api";

/**
 * The signed-in reader, from `/v1/auth/me` with the visitor's cookies, or null when
 * signed out. An API that cannot be reached also answers null: the page renders
 * signed out rather than failing.
 */
export async function getSessionUser(client?: ApiClient): Promise<SessionUser | null> {
  if (!client) return currentUser();
  return fetchMe(client);
}

/** Once per request: the root layout and the reader layout both ask. */
const currentUser = cache(async () => fetchMe(await visitorApi()));

async function fetchMe(client: ApiClient): Promise<SessionUser | null> {
  try {
    const { data } = await client.GET("/v1/auth/me", { cache: "no-store" });
    return data ?? null;
  } catch {
    return null;
  }
}
