import type { ApiClient, MyRequest, PublicRequest, PublicRequests, SellerRequest } from "@binah/openapi-client";

/**
 * « Mes demandes » (story 11-01): the signed-in reader's requests, newest first, with the shops'
 * answers; their open ones' ids; the requests they said « moi aussi » to, and the open ones' ids
 * (story 11-04).
 */
export type MyRequestsBoard = { items: MyRequest[]; ownOpenIds: string[]; supported: PublicRequest[]; supportedIds: string[] };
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

export type SellerRequestsRead =
  | { kind: "requests"; items: SellerRequest[] }
  | { kind: "signedOut" }
  | { kind: "forbidden" }
  | { kind: "notApproved" };

/**
 * « Ce que les lecteurs n'ont pas trouvé » (story 11-01): the open requests of the seller's approved
 * shop's city, from `@Roles('SELLER')` with the visitor's cookies (the layout's gate is UX only,
 * RULES.md). 403 `SHOP_NOT_APPROVED`: no approved shop; any other 403: not a seller.
 */
export async function readSellerRequests(client: ApiClient): Promise<SellerRequestsRead> {
  const { data, error, response } = await client.GET("/v1/seller/requests", { cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403)
    return (error as { error?: { code?: string } } | undefined)?.error?.code === "SHOP_NOT_APPROVED" ? { kind: "notApproved" } : { kind: "forbidden" };
  if (!data) throw new Error(`GET /v1/seller/requests failed with status ${response.status}`);
  return { kind: "requests", items: data.items };
}
