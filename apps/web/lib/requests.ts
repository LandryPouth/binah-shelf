import type { AnswerAvailability, BookCondition, PublicRequests, RequestCondition, RequestSupport } from "@binah/openapi-client";
import type { City } from "@binah/shared";
import { type ApiFailure, readApiFailure } from "./api-errors";
import { routes } from "./navigation";
import { fetchWithSession } from "./session-client";

/**
 * Asking for a book, « moi aussi » and answering a request (stories 11-01, 11-04), from the browser
 * through the site's own origin. The API decides everything (the reader and the shop are the session's); a refusal comes
 * back as its failure, said by `errorText`.
 */
export type RequestOutcome =
  | { ok: true }
  | { ok: false; error: "signedOut" }
  | { ok: false; error: "rateLimited" }
  | { ok: false; error: "refused"; failure: ApiFailure };

/** The same outcome, with what the API answered when it went through. */
export type RequestAnswerOutcome<T> = Exclude<RequestOutcome, { ok: true }> | { ok: true; data: T };

async function call<T>(method: "POST" | "DELETE", path: string, body: unknown, fetcher: typeof fetch): Promise<RequestAnswerOutcome<T>> {
  let res: Response;
  try {
    res = await fetchWithSession(
      path,
      { method, credentials: "same-origin", ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) },
      fetcher,
    );
  } catch {
    return { ok: false, error: "refused", failure: {} };
  }
  if (res.ok) return { ok: true, data: (await res.json().catch(() => null)) as T };
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 429) return { ok: false, error: "rateLimited" };
  return { ok: false, error: "refused", failure: readApiFailure(await res.json().catch(() => null), res.status) };
}

async function send(path: string, body: unknown, fetcher: typeof fetch): Promise<RequestOutcome> {
  const outcome = await call<unknown>("POST", path, body, fetcher);
  return outcome.ok ? { ok: true } : outcome;
}

/** The form of « Demander un livre » (story 11-04); blank optional fields are left out. */
export type RequestDraft = {
  title: string;
  city: City;
  author?: string;
  details?: string;
  acceptedCondition?: RequestCondition;
  budgetXaf?: number;
  school?: boolean;
  /** The suggested book the reader linked it to, by its slug. */
  bookSlug?: string;
  /** « Une photo de la couverture ? »: the reader's confirmed upload (story 11-04). */
  photoId?: string;
};

/** « Publier ma demande »: `POST /api/v1/requests`. */
export function postRequest(draft: RequestDraft, fetcher: typeof fetch = fetch): Promise<RequestOutcome> {
  return send("/api/v1/requests", draft, fetcher);
}

/** « moi aussi » (on) or « vous aussi » tapped again (off): `POST|DELETE /api/v1/requests/{id}/support`. */
export function setSupport(id: string, on: boolean, fetcher: typeof fetch = fetch): Promise<RequestAnswerOutcome<RequestSupport>> {
  return call<RequestSupport>(on ? "POST" : "DELETE", `/api/v1/requests/${encodeURIComponent(id)}/support`, undefined, fetcher);
}

/** The public tabs of « On cherche… ». */
export type PublicRequestTab = "popular" | "recent" | "found";

/** A page of a public tab, anonymous: `GET /api/v1/requests?tab=&cursor=`; null when the API fails. */
export async function fetchRequests(tab: PublicRequestTab, cursor: string | null, fetcher: typeof fetch = fetch): Promise<PublicRequests | null> {
  const query = new URLSearchParams({ tab, ...(cursor ? { cursor } : {}) });
  try {
    const res = await fetcher(`/api/v1/requests?${query.toString()}`, { credentials: "same-origin", cache: "no-store" });
    return res.ok ? ((await res.json()) as PublicRequests) : null;
  } catch {
    return null;
  }
}

/** « Je l'ai » (story 11-05): the copy's condition, the price, when it can be had, and the book the shop says it is. */
export type SellerAnswer = { priceXaf: number; condition: BookCondition; availability: AnswerAvailability; bookSlug?: string };

/** « Envoyer aux N lecteurs »: `POST /api/v1/seller/requests/{id}/answer`. */
export function answerRequest(id: string, answer: SellerAnswer, fetcher: typeof fetch = fetch): Promise<RequestOutcome> {
  return send(`/api/v1/seller/requests/${encodeURIComponent(id)}/answer`, answer, fetcher);
}

/** « Signaler » (story 11-05): `POST /api/v1/seller/requests/{id}/report`; the owner reads it, the request stays. */
export async function reportRequest(id: string, fetcher: typeof fetch = fetch): Promise<RequestOutcome> {
  return send(`/api/v1/seller/requests/${encodeURIComponent(id)}/report`, undefined, fetcher);
}

/** The conditions a shop may answer with (board Vendeur-demandes), those the request accepts only (the API's rule). */
export function answerConditions(accepted: RequestCondition): BookCondition[] {
  if (accepted === "NEW_ONLY") return ["NEW"];
  if (accepted === "USED") return ["VERY_GOOD", "GOOD"];
  return ["NEW", "VERY_GOOD", "GOOD"];
}

/** « Disponible », in the board's order. */
export const AVAILABILITIES: AnswerAvailability[] = ["IN_SHOP", "ORDER_7_DAYS", "ORDER_15_DAYS"];

/**
 * « Mettre en vente » (story 11-05): the add-book form prefilled with the book (the request's
 * link, else what the reader typed), the price and the condition answered; its photo is still
 * required there (rule P4).
 */
export function putOnSaleHref(
  request: { title: string; author: string | null; book: { title: string; author: string } | null },
  answer: { priceXaf: number; condition: BookCondition | null },
): string {
  const query = new URLSearchParams({ title: request.book?.title ?? request.title, price: String(answer.priceXaf) });
  const author = request.book?.author ?? request.author;
  if (author) query.set("author", author);
  if (answer.condition) query.set("condition", answer.condition);
  return `${routes.sellerBookNew}?${query.toString()}`;
}

/** The conditions « Mettre en vente » may carry (story 11-05). */
const CONDITIONS: readonly BookCondition[] = ["NEW", "LIKE_NEW", "VERY_GOOD", "GOOD", "ACCEPTABLE"];

/**
 * « Mettre en vente » of a request (story 11-05): `?title=&author=&price=&condition=` prefill the
 * form, each value only when it is one the form takes; nothing else is read. The photo stays required.
 */
export function putOnSalePrefill(params: Record<string, string | string[] | undefined>) {
  const one = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value.trim().slice(0, 200) : "";
  };
  const title = one("title");
  if (!title) return undefined;
  const condition = one("condition");
  const price = one("price");
  return {
    book: { title, author: one("author") },
    copy: {
      ...((CONDITIONS as readonly string[]).includes(condition) && { condition: condition as BookCondition }),
      ...(/^\d{1,6}$/.test(price) && { price }),
    },
  };
}
