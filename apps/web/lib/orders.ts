import { formatTime } from "@binah/shared";
import type { ApiClient, Order } from "@binah/openapi-client";
import { NO_DATE } from "@/lib/format";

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

/**
 * The ref of `/orders/[ref]` as Next gives it (already decoded: never decoded again, so a lone
 * `%` is no order instead of a URIError), upper-cased; anything not shaped BNH-DDMM-NNNN is null
 * and the page is the 404 one.
 */
export function orderRefOf(param: string): string | null {
  const ref = param.toUpperCase();
  return /^BNH-\d{4}-\d{4}$/.test(ref) ? ref : null;
}

/**
 * The hold's end as Douala reads it (UTC+1 all year): « 14 h 32 » in French, as the boards write
 * it; « 14:32 » in English (`formatTime`, story 12-03).
 */
export function doualaTime(at: string | Date, locale: string = "fr"): string {
  let time: string;
  try {
    time = formatTime(locale, at);
  } catch (error) {
    // Not a date (story 12-03, review 2 P2-2): a dash on the order page, never a crashed page.
    if (error instanceof RangeError) return NO_DATE;
    throw error;
  }
  if (locale === "en") return time;
  const [hour, minute] = time.split(":");
  return `${Number(hour)} h ${minute}`;
}
