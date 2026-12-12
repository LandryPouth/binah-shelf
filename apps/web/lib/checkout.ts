import type { ApiClient, Checkout, CheckoutOptions, CheckoutZone, Order, PlaceOrder, SavedAddress } from "@binah/openapi-client";
import { districtKey } from "@binah/shared";
import { fetchWithSession } from "./session-client";

/**
 * The checkout (story 07-04). The API computes every fee and total and checks every choice
 * against the shop's options as they are now; this file only carries the reader's choice and
 * reads the answers. No server-only import: `/checkout`'s client view loads it.
 */

/** `/checkout` as the page reads it, or signed out between the guard and the data. */
export type CheckoutRead = { signedOut: false; checkout: Checkout } | { signedOut: true };

/** `GET /v1/checkout` through a client that speaks for the visitor (`visitorApi()`). Throws when the API fails. */
export async function readCheckout(client: ApiClient): Promise<CheckoutRead> {
  const { data, response } = await client.GET("/v1/checkout", { cache: "no-store" });
  if (response.status === 401) return { signedOut: true };
  if (!data) throw new Error(`GET /v1/checkout failed with status ${response.status}`);
  return { signedOut: false, checkout: data };
}

/**
 * The mode picked in « Comment recevoir vos livres ? » (story 07-08: two modes only, the shop
 * delivers itself): « Livraison » or « Retrait à la boutique ». The delivery's zone comes from
 * the district the reader picks, through the shop's district grid.
 */
export type ModeChoice = { kind: "delivery" } | { kind: "pickup" };

/** What the address form holds. */
export type AddressDraft = { name: string; phone: string; district: string; addressLine: string; landmark: string };
export const EMPTY_DRAFT: AddressDraft = { name: "", phone: "", district: "", addressLine: "", landmark: "" };

/** A district's price as the grid gives it: the zone `POST /v1/orders` names, its delay and fee. */
export type DistrictPrice = { zoneId: string; delay: CheckoutZone["delay"]; feeXaf: number };

/**
 * The price of `district` in `city` (as the API's `priceOfDistrict` and `zoneServes`): the named
 * district's, accents and case ignored, else the city's « Reste de » price; null when the shop does
 * not deliver there. One district, one price: a district typed under « Autre quartier » that a
 * zone names gets that zone's price.
 */
export function priceOf(options: CheckoutOptions, city: string, district: string): DistrictPrice | null {
  if (!district.trim()) return null;
  const key = districtKey(district);
  const named = options.grid.districts.find((d) => d.city === city && districtKey(d.district) === key);
  const found = named ?? options.grid.rests.find((r) => r.city === city);
  return found ? { zoneId: found.zoneId, delay: found.delay, feeXaf: found.feeXaf } : null;
}

/** The lowest delivery fee of the shop: « Livraison · dès 1 000 F » until a district is picked; null with no zone. */
export function lowestFee(options: CheckoutOptions): number | null {
  return options.zones.length ? Math.min(...options.zones.map((zone) => zone.feeXaf)) : null;
}

/** The first mode the page offers: « Livraison » when the shop has a zone, else pickup when it has a slot. */
export function firstMode(options: CheckoutOptions): ModeChoice | null {
  if (options.zones.length) return { kind: "delivery" };
  return options.pickup.slots.length ? { kind: "pickup" } : null;
}

/** The shop's delivery price for a saved address, null when it does not deliver there. */
export function addressPrice(options: CheckoutOptions, address: SavedAddress): DistrictPrice | null {
  return priceOf(options, address.city, address.district);
}

/** The reader's choice, as `POST /v1/orders` takes it: a delivery names the zone and the fee the page showed. */
export type OrderInput =
  | { mode: { kind: "pickup" }; slot: string; recipient: { name: string; phone: string } }
  | { mode: { kind: "delivery" }; price: DistrictPrice; addressId: string }
  | { mode: { kind: "delivery" }; price: DistrictPrice; address: AddressDraft };

/**
 * The cart's lines as the API compares them (`cartKey`): `listingId:quantity`, sorted,
 * comma-separated (`cartKeyOf` in the API's `checkout.dto.ts` writes them the same way).
 */
export function cartKeyOf(cart: Pick<Checkout["cart"], "items">): string {
  return cart.items
    .map((item) => `${item.copy.listingId}:${item.quantity}`)
    .sort()
    .join(",");
}

/**
 * The body of `POST /v1/orders` for `input`, with the fee, the books total and the lines the page
 * showed (the API refuses another: HANDOVER_CHANGED, CART_CHANGED).
 */
export function orderBody(input: OrderInput, idempotencyKey: string, shown: { booksXaf: number; cartKey: string }): PlaceOrder {
  const base = { idempotencyKey, booksXaf: shown.booksXaf, cartKey: shown.cartKey, acceptTerms: true as const };
  if (input.mode.kind === "pickup" && "slot" in input) return { ...base, feeXaf: 0, mode: "CUSTOMER_PICKUP", pickupSlot: input.slot, recipient: input.recipient };
  if (!("price" in input)) throw new Error("A delivery names its price");
  const { zoneId, feeXaf } = input.price;
  if ("addressId" in input) return { ...base, feeXaf, mode: "SELLER_DELIVERY", zoneId, addressId: input.addressId };
  const { name, phone, district, addressLine, landmark } = input.address;
  return { ...base, feeXaf, mode: "SELLER_DELIVERY", zoneId, address: { name, phone, district, addressLine, ...(landmark.trim() ? { landmark } : {}) } };
}

/**
 * Why « Payer » did not make the order: `signedOut`; `changed` (409 HANDOVER_CHANGED: the shop's
 * options now, the page shows them); `cartChanged` (409 CART_CHANGED: a line or a price changed
 * since the page, which reloads its total); `paused` (409 SHOP_PAUSED: the shop paused while the
 * page was open, which reloads to say so); `unavailable` (a line sold meanwhile: back to `/cart`);
 * `refused` (another 409, or a 400 the API worded: its French message, and the fields it names);
 * `rateLimited` (429: too many attempts from this account or address, story 14-03: nothing was
 * written, the page words it in its language); `failed` (network, server).
 */
export type OrderFailure =
  | { ok: false; error: "signedOut" }
  | { ok: false; error: "changed"; message: string; options: CheckoutOptions }
  | { ok: false; error: "cartChanged"; message: string }
  | { ok: false; error: "paused"; message: string }
  | { ok: false; error: "unavailable"; message: string }
  | { ok: false; error: "refused"; code: string; message: string; fields: string[] }
  | { ok: false; error: "rateLimited" }
  | { ok: false; error: "failed" };

type ErrorBody = { error?: { code?: unknown; message?: unknown; details?: unknown } };

async function failureOf(res: Response): Promise<OrderFailure> {
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 429) return { ok: false, error: "rateLimited" };
  if (res.status !== 400 && res.status !== 409) return { ok: false, error: "failed" };
  let body: ErrorBody;
  try {
    body = (await res.json()) as ErrorBody;
  } catch {
    return { ok: false, error: "failed" };
  }
  const { code, message, details } = body.error ?? {};
  if (typeof code !== "string" || typeof message !== "string") return { ok: false, error: "failed" };
  if (code === "HANDOVER_CHANGED" && details && typeof details === "object" && "options" in details)
    return { ok: false, error: "changed", message, options: (details as { options: CheckoutOptions }).options };
  if (code === "CART_CHANGED") return { ok: false, error: "cartChanged", message };
  if (code === "SHOP_PAUSED") return { ok: false, error: "paused", message };
  if (code === "COPIES_UNAVAILABLE" || code === "CART_EMPTY") return { ok: false, error: "unavailable", message };
  const fields = Array.isArray(details) ? details.flatMap((d) => (d && typeof d === "object" && typeof (d as { field?: unknown }).field === "string" ? [(d as { field: string }).field] : [])) : [];
  return { ok: false, error: "refused", code, message, fields };
}

/**
 * `POST /v1/orders` from the browser. `body.idempotencyKey` is made once per checkout and sent
 * again on a retry, so a double tap or a lost answer never makes a second order.
 */
export async function placeOrder(body: PlaceOrder, send: typeof fetch = fetch): Promise<{ ok: true; order: Order } | OrderFailure> {
  let res: Response;
  try {
    res = await fetchWithSession(
      "/api/v1/orders",
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  if (res.ok) return { ok: true, order: (await res.json()) as Order };
  return failureOf(res);
}

/** « 26 déc. »: the last day of a pause (`YYYY-MM-DD`), as the boards write it. */
export function pauseDay(until: string): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${until}T00:00:00Z`));
}
