import type { ApiClient, components } from "@binah/openapi-client";
import { refusedContact, type ContactError } from "./seller-listings";
import { adminGateRefusal, fetchWithSession } from "./session-client";

export type OrderRating = components["schemas"]["OrderRatingDto"];
export type StoreRatings = components["schemas"]["StoreRatingsDto"];
export type PublicRating = components["schemas"]["PublicRatingDto"];
export type SellerRatings = components["schemas"]["SellerRatingsDto"];
export type SellerRating = components["schemas"]["SellerRatingDto"];
export type RatingTagCount = components["schemas"]["RatingTagCountDto"];
/** Whose page: the reader's order (`/v1/orders/…`) or the shop's parcel (`/v1/seller/orders/…`). */
export type RatingSide = "reader" | "shop";

/**
 * The visitor's own rating of an order (story 18-04), with their cookies. Null when there is none
 * to show (not theirs, not paid, or unreadable): the order's page stands without the block.
 */
export async function readOrderRating(client: ApiClient, ref: string, side: RatingSide): Promise<OrderRating | null> {
  try {
    const options = { params: { path: { ref } }, cache: "no-store" } as const;
    const { data } = side === "reader" ? await client.GET("/v1/orders/{ref}/rating", options) : await client.GET("/v1/seller/orders/{ref}/rating", options);
    return data ?? null;
  } catch {
    return null;
  }
}

/** The same read from the browser, after « already sent »; null when it cannot be read. */
export async function rereadOrderRating(ref: string, side: RatingSide, send: typeof fetch = fetch): Promise<OrderRating | null> {
  try {
    const res = await fetchWithSession(`/api${orderRating(side, ref)}`, { credentials: "same-origin", cache: "no-store" }, send);
    return res.ok ? ((await res.json()) as OrderRating) : null;
  } catch {
    return null;
  }
}

/** A shop's published ratings; null when unreadable: its page stands without the section. */
export async function readStoreRatings(client: ApiClient, slug: string): Promise<StoreRatings | null> {
  try {
    const { data } = await client.GET("/v1/stores/{slug}/ratings", { params: { path: { slug } }, cache: "no-store" });
    return data ?? null;
  } catch {
    return null;
  }
}

/** « Ce que disent les boutiques »: `tags` null under 3 shops; undefined when unreadable (no section). */
export async function readReceivedTags(client: ApiClient): Promise<RatingTagCount[] | null | undefined> {
  try {
    const { data } = await client.GET("/v1/me/ratings/received", { cache: "no-store" });
    return data ? data.tags : undefined;
  } catch {
    return undefined;
  }
}

export type MySellerRatings = { kind: "ratings"; ratings: SellerRatings } | { kind: "signedOut" } | { kind: "notApproved" } | { kind: "forbidden" } | { kind: "failed" };

/** The shop's own published ratings, from `@Roles('SELLER')` with the visitor's cookies. */
export async function readSellerRatings(client: ApiClient): Promise<MySellerRatings> {
  try {
    const { data, error, response } = await client.GET("/v1/seller/ratings", { cache: "no-store" });
    if (response.status === 401) return { kind: "signedOut" };
    if (response.status === 403) return (error as { error?: { code?: string } } | undefined)?.error?.code === "SHOP_NOT_APPROVED" ? { kind: "notApproved" } : { kind: "forbidden" };
    return data ? { kind: "ratings", ratings: data } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

/** The next page of a shop's ratings, in the browser; null when it could not be read. */
export async function moreStoreRatings(slug: string, cursor: string, send: typeof fetch = fetch): Promise<StoreRatings | null> {
  try {
    const res = await send(`/api/v1/stores/${encodeURIComponent(slug)}/ratings?cursor=${encodeURIComponent(cursor)}`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as StoreRatings) : null;
  } catch {
    return null;
  }
}

/** The same for the shop's own list. */
export async function moreSellerRatings(cursor: string, send: typeof fetch = fetch): Promise<SellerRatings | null> {
  try {
    const res = await fetchWithSession(`/api/v1/seller/ratings?cursor=${encodeURIComponent(cursor)}`, { credentials: "same-origin", cache: "no-store" }, send);
    return res.ok ? ((await res.json()) as SellerRatings) : null;
  } catch {
    return null;
  }
}

/**
 * A write's answer, or why not. `contact`: the 14-02 guard refused a phone, a link, an e-mail or a
 * tag in the text (said with `ratings.contact.<reason>`); `code`: an API code the `errors` catalogue says.
 */
export type RatingOutcome<T> = { ok: true; data: T } | { ok: false; signedOut?: boolean; contact?: ContactError; code?: string };

async function write<T>(path: string, body: unknown, textField: string, send: typeof fetch): Promise<RatingOutcome<T>> {
  try {
    const res = await fetchWithSession(
      `/api${path}`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      send,
    );
    if (res.status === 401) return { ok: false, signedOut: true };
    const answer = (await res.json().catch(() => null)) as (T & { error?: { code?: unknown; details?: unknown } }) | null;
    if (res.ok && answer) return { ok: true, data: answer };
    const contact = refusedContact(answer?.error?.details, textField);
    if (contact) return { ok: false, contact };
    const code = answer?.error?.code;
    return { ok: false, code: typeof code === "string" ? code : undefined };
  } catch {
    return { ok: false };
  }
}

const orderRating = (side: RatingSide, ref: string) => `${side === "reader" ? "/v1/orders" : "/v1/seller/orders"}/${encodeURIComponent(ref)}/rating`;

export const sendShopRating = (ref: string, body: components["schemas"]["SendShopRatingDto"], send: typeof fetch = fetch) =>
  write<OrderRating>(orderRating("reader", ref), body, "comment", send);

export const sendReaderRating = (ref: string, tags: components["schemas"]["SendReaderRatingDto"]["tags"], send: typeof fetch = fetch) =>
  write<OrderRating>(orderRating("shop", ref), { tags }, "comment", send);

export const replyRating = (id: string, text: string, send: typeof fetch = fetch) =>
  write<SellerRating>(`/v1/seller/ratings/${encodeURIComponent(id)}/reply`, { text }, "text", send);

export type HideOutcome = { ok: true } | { ok: false; secondFactor?: boolean; signedOut?: boolean; code?: string };

/** « Masquer » (the owner, from the shop's public page): behind the guichet's gate (story 10-07). */
export async function hideRating(id: string, reason: string, send: typeof fetch = fetch): Promise<HideOutcome> {
  try {
    const res = await fetchWithSession(
      `/api/v1/admin/ratings/${encodeURIComponent(id)}/hide`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason }) },
      send,
    );
    if (res.ok) return { ok: true };
    const refused = await adminGateRefusal(res);
    if (refused === "secondFactor") return { ok: false, secondFactor: true };
    if (refused === "signedOut") return { ok: false, signedOut: true };
    const answer = (await res.json().catch(() => null)) as { error?: { code?: unknown } } | null;
    const code = answer?.error?.code;
    return { ok: false, code: typeof code === "string" ? code : undefined };
  } catch {
    return { ok: false };
  }
}
