import type { ApiClient } from "@binah/openapi-client";
import type { MyNotifications } from "./notifications-client";

/**
 * `GET /v1/me/notifications` on the server, with the visitor's own client (story 11-03); null when
 * it cannot be read: « Ce qu'on vous envoie » shows its error state, the rest of the page still works.
 */
export async function readMyNotifications(client: ApiClient): Promise<MyNotifications | null> {
  try {
    const { data } = await client.GET("/v1/me/notifications", { cache: "no-store" });
    return data ?? null;
  } catch {
    // The API unreachable: the page's own calls say so; this section only shows its error state.
    return null;
  }
}
