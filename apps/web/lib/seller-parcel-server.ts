import type { ApiClient, SellerParcel } from "@binah/openapi-client";

export type MyParcel = { kind: "parcel"; parcel: SellerParcel } | { kind: "signedOut" } | { kind: "forbidden" } | { kind: "notApproved" } | { kind: "notFound" };

/**
 * One parcel of the seller's approved shop (story 07-07), from `@Roles('SELLER')` with the
 * visitor's cookies (the layout's gate is UX only, RULES.md). 404: another shop's, not paid, or
 * unknown, the same « introuvable ».
 */
export async function getMyParcel(client: ApiClient, ref: string): Promise<MyParcel> {
  const { data, error, response } = await client.GET("/v1/seller/orders/{ref}", { params: { path: { ref } }, cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403) return (error as { error?: { code?: string } } | undefined)?.error?.code === "SHOP_NOT_APPROVED" ? { kind: "notApproved" } : { kind: "forbidden" };
  if (response.status === 404) return { kind: "notFound" };
  if (!data) throw new Error(`GET /v1/seller/orders/{ref} failed with status ${response.status}`);
  return { kind: "parcel", parcel: data };
}
