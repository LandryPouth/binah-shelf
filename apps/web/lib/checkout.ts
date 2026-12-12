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

/** The mode picked in « Comment recevoir vos livres ? »: a zone by its id, or pickup. */
export type ModeChoice = { kind: "zone"; zoneId: string } | { kind: "pickup" };

/** What the address form holds. */
export type AddressDraft = { name: string; phone: string; district: string; addressLine: string; landmark: string };
export const EMPTY_DRAFT: AddressDraft = { name: "", phone: "", district: "", addressLine: "", landmark: "" };

/** The fee shown for `mode`: the zone's, 0 for pickup; null while nothing is picked. */
export function feeOf(options: CheckoutOptions, mode: ModeChoice | null): number | null {
  if (!mode) return null;
  if (mode.kind === "pickup") return 0;
  return options.zones.find((zone) => zone.id === mode.zoneId)?.feeXaf ?? null;
}

/** The first mode the page offers: the first zone, else pickup when the shop has a slot. */
export function firstMode(options: CheckoutOptions): ModeChoice | null {
  const zone = options.zones[0];
  if (zone) return { kind: "zone", zoneId: zone.id };
  return options.pickup.slots.length ? { kind: "pickup" } : null;
}

/** Whether `zone` serves a district (as the API's `zoneServes`): named by it, or its city's rest when no other zone names it. */
export function zoneServes(zones: CheckoutZone[], zone: CheckoutZone, city: string, district: string): boolean {
  if (zone.city !== city || !district.trim()) return false;
  const key = districtKey(district);
  const named = (z: CheckoutZone) => !z.restOfCity && z.city === city && z.districts.some((d) => districtKey(d) === key);
  return zone.restOfCity ? !zones.some(named) : named(zone);
}

/** The saved addresses the chosen zone delivers to, last used first. */
export function addressesFor(options: CheckoutOptions, zoneId: string, addresses: SavedAddress[]): SavedAddress[] {
  const zone = options.zones.find((z) => z.id === zoneId);
  return zone ? addresses.filter((address) => zoneServes(options.zones, zone, address.city, address.district)) : [];
}

/** The reader's choice, as `POST /v1/orders` takes it. */
export type OrderInput =
  | { mode: { kind: "pickup" }; slot: string; recipient: { name: string; phone: string } }
  | { mode: { kind: "zone"; zoneId: string }; addressId: string }
  | { mode: { kind: "zone"; zoneId: string }; address: AddressDraft };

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
export function orderBody(options: CheckoutOptions, input: OrderInput, idempotencyKey: string, shown: { booksXaf: number; cartKey: string }): PlaceOrder | null {
  const fee = feeOf(options, input.mode);
  if (fee === null) return null;
  const base = { idempotencyKey, feeXaf: fee, booksXaf: shown.booksXaf, cartKey: shown.cartKey, acceptTerms: true as const };
  if (input.mode.kind === "pickup" && "slot" in input) return { ...base, mode: "CUSTOMER_PICKUP", pickupSlot: input.slot, recipient: input.recipient };
  if (input.mode.kind !== "zone") return null;
  const zoneId = input.mode.zoneId;
  const zone = options.zones.find((z) => z.id === zoneId)!;
  if ("addressId" in input) return { ...base, mode: zone.mode, zoneId, addressId: input.addressId };
  if (!("address" in input)) return null;
  const { name, phone, district, addressLine, landmark } = input.address;
  return { ...base, mode: zone.mode, zoneId, address: { name, phone, district, addressLine, ...(landmark.trim() ? { landmark } : {}) } };
}

/**
 * Why « Payer » did not make the order: `signedOut`; `changed` (409 HANDOVER_CHANGED: the shop's
 * options now, the page shows them); `cartChanged` (409 CART_CHANGED: a line or a price changed
 * since the page, which reloads its total); `paused` (409 SHOP_PAUSED: the shop paused while the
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

/** « 26 déc. »: the last day of a pause (`YYYY-MM-DD`), as the boards write it. */
export function pauseDay(until: string): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${until}T00:00:00Z`));
}
