import { visitorApi } from "./api";

/**
 * The unread count of the guichet's « Idées » tab (story 10-01), read by the admin layout with the
 * visitor's cookies from `@Roles('ADMIN')`; `null` (no count shown) when it cannot be read, a
 * visitor who is not an admin included. A `router.refresh()` reads it again.
 */
export async function readUnreadIdeaCount(): Promise<number | null> {
  try {
    const { data } = await (await visitorApi()).GET("/v1/admin/ideas", { params: { query: { state: "unread" } }, cache: "no-store" });
    return data ? data.unreadCount : null;
  } catch {
    return null;
  }
}
