import type { ApiClient, Checkout, CheckoutOptions, CheckoutZone, Order, PlaceOrder, SavedAddress } from "@binah/openapi-client";
import { type ApiFailure, readApiFailure } from "./api-errors";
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
 * The price of `district` in `city` (as the API's `priceOfDistrict`): the named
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
 * The cart's lines as the API compares them (`cartKey`): `listingId:quantity:language` (`-`: none
 * given), sorted, comma-separated (`cartKeyOf` in the API's `checkout.dto.ts` writes them the same
 * way). An API from before story 15-15 answers no `language`: the old form it reads.
 */
export function cartKeyOf(cart: Pick<Checkout["cart"], "items">): string {
  return cart.items
    .map((item) => {
      const language: string | null | undefined = item.copy.language;
      return `${item.copy.listingId}:${item.quantity}${language === undefined ? "" : `:${language ?? "-"}`}`;
    })
    .sort()
    .join(",");
}

/**
 * The body of `POST /v1/orders` for `input`, with the delivery fee, the books total, the service
 * fee and the lines the page showed (the API refuses another: HANDOVER_CHANGED, CART_CHANGED,
 * SERVICE_FEE_CHANGED).
 */
export function orderBody(input: OrderInput, idempotencyKey: string, shown: { booksXaf: number; serviceFeeXaf: number; cartKey: string }): PlaceOrder {
  const base = { idempotencyKey, booksXaf: shown.booksXaf, serviceFeeXaf: shown.serviceFeeXaf, cartKey: shown.cartKey, acceptTerms: true as const };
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
 * since the page, which reloads its total); `feeChanged` (409 SERVICE_FEE_CHANGED, story 08-03: the
 * service fee moved since the page, which reloads it); `paused` (409 SHOP_PAUSED: the shop paused while the
 * page was open, which reloads to say so); `unavailable` (a line sold meanwhile: back to `/cart`);
 * `refused` (another 409, or a 400: the fields it names); `rateLimited` (429: too many attempts from
 * this account or address, story 14-03: nothing was written, the page words it in its language);
 * `failed` (network, server). Each refusal keeps the API's `failure` (code, details, request id),
 * said in the page's language by `errorText` (story 12-02): never the API's French `message`.
 */
export type OrderFailure =
  | { ok: false; error: "signedOut" }
  | { ok: false; error: "changed"; failure: ApiFailure; options: CheckoutOptions }
  | { ok: false; error: "cartChanged"; failure: ApiFailure }
  | { ok: false; error: "feeChanged"; failure: ApiFailure }
  | { ok: false; error: "paused"; failure: ApiFailure }
  | { ok: false; error: "unavailable"; failure: ApiFailure }
  | { ok: false; error: "refused"; code: string; failure: ApiFailure; fields: string[] }
  | { ok: false; error: "rateLimited" }
  | { ok: false; error: "failed" };

async function failureOf(res: Response): Promise<OrderFailure> {
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 429) return { ok: false, error: "rateLimited" };
  if (res.status !== 400 && res.status !== 409) return { ok: false, error: "failed" };
  const failure = readApiFailure(await res.json().catch(() => null), res.status);
  const { code, details } = failure;
  if (!code) return { ok: false, error: "failed" };
  if (code === "HANDOVER_CHANGED" && details && typeof details === "object" && "options" in details)
    return { ok: false, error: "changed", failure, options: (details as { options: CheckoutOptions }).options };
  if (code === "CART_CHANGED") return { ok: false, error: "cartChanged", failure };
  if (code === "SERVICE_FEE_CHANGED") return { ok: false, error: "feeChanged", failure };
  if (code === "SHOP_PAUSED") return { ok: false, error: "paused", failure };
  if (code === "COPIES_UNAVAILABLE" || code === "CART_EMPTY") return { ok: false, error: "unavailable", failure };
  const fields = Array.isArray(details) ? details.flatMap((d) => (d && typeof d === "object" && typeof (d as { field?: unknown }).field === "string" ? [(d as { field: string }).field] : [])) : [];
  return { ok: false, error: "refused", code, failure, fields };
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

/**
 * Whether a price grid covers more than one city: then a named district reads with its city
 * (« Akwa, Douala »), since two cities can each name an « Akwa » at different prices.
 */
export function gridSpansCities(grid: { districts: { city: string }[]; rests: { city: string }[] }): boolean {
  return new Set([...grid.districts, ...grid.rests].map((place) => place.city)).size > 1;
}
