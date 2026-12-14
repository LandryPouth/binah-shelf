import { fetchWithSession } from "./session-client";

/**
 * « Retirer ce titre » (story 15-03), an admin on a book page: `DELETE /v1/admin/title-aliases/:id`
 * through the site's own origin. The API checks the role and journals it; a title already gone
 * (404) is as good as removed. False on any other failure.
 */
export async function removeTitleAlias(id: string, send: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchWithSession(`/api/v1/admin/title-aliases/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin" }, send);
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
