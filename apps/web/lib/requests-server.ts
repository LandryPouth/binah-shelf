import type { ApiClient, MyRequest, PublicRequests, SellerRequests, SupportedRequest } from "@binah/openapi-client";
import { visitorApi } from "@/lib/api";

/**
 * « Mes demandes » (story 11-01): the signed-in reader's requests, newest first, with the shops'
 * answers; their open ones' ids; the requests they said « moi aussi » to, and the open ones' ids
 * (story 11-04).
 */
export type MyRequestsBoard = { items: MyRequest[]; ownOpenIds: string[]; supported: SupportedRequest[]; supportedIds: string[] };
export type MyRequestsRead = ({ signedOut: false } & MyRequestsBoard) | { signedOut: true };

/** `GET /v1/requests/mine` with the visitor's cookies. Throws when the API fails. */
export async function readMyRequests(client: ApiClient): Promise<MyRequestsRead> {
  const { data, response } = await client.GET("/v1/requests/mine", { cache: "no-store" });
  if (response.status === 401) return { signedOut: true };
  if (!data) throw new Error(`GET /v1/requests/mine failed with status ${response.status}`);
  return { signedOut: false, items: data.items, ownOpenIds: data.ownOpenIds, supported: data.supported, supportedIds: data.supportedIds };
}

/** « Les plus demandés », first page, every city (story 11-04): anonymous. Throws when the API fails. */
export async function readPopularRequests(client: ApiClient): Promise<PublicRequests> {
  const { data, response } = await client.GET("/v1/requests", { params: { query: { tab: "popular" } }, cache: "no-store" });
  if (!data) throw new Error(`GET /v1/requests failed with status ${response.status}`);
  return data;
}

export type SellerRequestsRead = ({ kind: "requests" } & SellerRequests) | { kind: "signedOut" } | { kind: "forbidden" } | { kind: "notApproved" };

/** The shop's tabs on « Demandes » (story 11-05). */
export const SELLER_REQUEST_TABS = ["popular", "mine-shelves", "school", "answered"] as const;
export type SellerRequestTab = (typeof SELLER_REQUEST_TABS)[number];

/** `?tab=` of the page; anything else is « Les plus demandés ». */
export function sellerTabOf(value: string | string[] | undefined): SellerRequestTab {
  return (SELLER_REQUEST_TABS as readonly string[]).includes(String(value)) ? (value as SellerRequestTab) : "popular";
}

/**
 * « Ce que les lecteurs n'ont pas trouvé » (stories 11-01, 11-05): the tab `tab` of the open requests
 * of the seller's approved shop's city, with the four counts, from `@Roles('SELLER')` with the
 * visitor's cookies (the layout's gate is UX only, RULES.md). 403 `SHOP_NOT_APPROVED`: no approved
 * shop; any other 403: not a seller.
 */
export async function readSellerRequests(client: ApiClient, tab: SellerRequestTab = "popular"): Promise<SellerRequestsRead> {
  const { data, error, response } = await client.GET("/v1/seller/requests", { params: { query: { tab } }, cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403)
    return (error as { error?: { code?: string } } | undefined)?.error?.code === "SHOP_NOT_APPROVED" ? { kind: "notApproved" } : { kind: "forbidden" };
  if (!data) throw new Error(`GET /v1/seller/requests failed with status ${response.status}`);
  return { kind: "requests", ...data };
}

/**
 * The « Demandes » count of the seller navigation (story 11-05): new open requests of the city
 * since the shop last opened « Demandes », the ones it answered left out. No shop, not a seller,
 * or a failure: 0, never a guess, and the page still renders.
 */
export async function readFreshRequestCount(): Promise<number> {
  try {
    const { data } = await (await visitorApi()).GET("/v1/seller/requests/count", { cache: "no-store" });
    return data?.fresh ?? 0;
  } catch {
    return 0;
  }
}
