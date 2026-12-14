import type { City } from "@binah/shared";
import { type ApiFailure, readApiFailure } from "./api-errors";
import { fetchWithSession } from "./session-client";

/**
 * Asking for a book and answering a request (story 11-01), from the browser through the site's own
 * origin. The API decides everything (the reader and the shop are the session's); a refusal comes
 * back as its failure, said by `errorText`.
 */
export type RequestOutcome =
  | { ok: true }
  | { ok: false; error: "signedOut" }
  | { ok: false; error: "rateLimited" }
  | { ok: false; error: "refused"; failure: ApiFailure };

async function send(path: string, body: unknown, fetcher: typeof fetch): Promise<RequestOutcome> {
  let res: Response;
  try {
    res = await fetchWithSession(
      path,
      { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
      fetcher,
    );
  } catch {
    return { ok: false, error: "refused", failure: {} };
  }
  if (res.ok) return { ok: true };
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 429) return { ok: false, error: "rateLimited" };
  return { ok: false, error: "refused", failure: readApiFailure(await res.json().catch(() => null), res.status) };
}

/** « Publier ma demande »: `POST /api/v1/requests`. */
export function postRequest(title: string, city: City, fetcher: typeof fetch = fetch): Promise<RequestOutcome> {
  return send("/api/v1/requests", { title, city }, fetcher);
}

/** « Je l'ai » then « Envoyer »: `POST /api/v1/seller/requests/{id}/answer`. */
export function answerRequest(id: string, priceXaf: number, fetcher: typeof fetch = fetch): Promise<RequestOutcome> {
  return send(`/api/v1/seller/requests/${encodeURIComponent(id)}/answer`, { priceXaf }, fetcher);
}
