import type { ApiClient, MyRequest, SellerRequest } from "@binah/openapi-client";

/** « Mes demandes » (story 11-01): the signed-in reader's requests, newest first, with the shops' answers. */
export type MyRequestsRead = { signedOut: false; items: MyRequest[] } | { signedOut: true };

/** `GET /v1/requests/mine` with the visitor's cookies. Throws when the API fails. */
export async function readMyRequests(client: ApiClient): Promise<MyRequestsRead> {
  const { data, response } = await client.GET("/v1/requests/mine", { cache: "no-store" });
  if (response.status === 401) return { signedOut: true };
  if (!data) throw new Error(`GET /v1/requests/mine failed with status ${response.status}`);
  return { signedOut: false, items: data.items };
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
