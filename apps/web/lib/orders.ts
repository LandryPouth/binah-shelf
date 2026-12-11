import type { ApiClient, Order } from "@binah/openapi-client";

/** An order as its page reads it: the buyer's own, none (unknown or another's), or signed out meanwhile. */
export type OrderRead = { kind: "order"; order: Order } | { kind: "notFound" } | { kind: "signedOut" };

/** `GET /v1/orders/{ref}` through a client that speaks for the visitor (`visitorApi()`). Throws when the API fails. */
export async function readOrder(client: ApiClient, ref: string): Promise<OrderRead> {
  const { data, response } = await client.GET("/v1/orders/{ref}", { params: { path: { ref } }, cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 404 || response.status === 400) return { kind: "notFound" };
  if (!data) throw new Error(`GET /v1/orders/{ref} failed with status ${response.status}`);
  return { kind: "order", order: data };
}

/** « 14 h 32 »: a time as Douala reads it (Africa/Douala, UTC+1 all year), for the hold's end. */
export function doualaTime(at: string | Date): string {
  const parts = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Douala", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at));
  const hour = parts.find((part) => part.type === "hour")!.value;
  const minute = parts.find((part) => part.type === "minute")!.value;
  return `${Number(hour)} h ${minute}`;
}
