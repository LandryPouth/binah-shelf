import type { ApiClient, Cart } from "@binah/openapi-client";
import { fetchWithSession } from "./session-client";

/**
 * The reader's cart (story 07-01; the order is placed from `/checkout`, `lib/checkout.ts`, story 07-04). The API keys every call on the
 * session (its httpOnly cookies), never on an id sent from here, and computes every total and
 * availability: this file only carries them. No server-only import: the add button loads it in the browser.
 */

/** The cart as the page reads it, or signed out between the guard and the data. */
export type CartRead = { signedOut: false; cart: Cart } | { signedOut: true };

/** `GET /v1/cart` through a client that speaks for the visitor (`visitorApi()`). Throws when the API fails. */
export async function readCart(client: ApiClient): Promise<CartRead> {
  const { data, response } = await client.GET("/v1/cart", { cache: "no-store" });
  if (response.status === 401) return { signedOut: true };
  if (!data) throw new Error(`GET /v1/cart failed with status ${response.status}`);
  return { signedOut: false, cart: data };
}

/**
 * Why a call did not do what was asked: `signedOut` (sign in, then tap again), `refused` (a 404
 * or 409 whose French `message` the API wrote, shown as is), `failed` (network, server).
 */
export type CartFailure = { ok: false; error: "signedOut" } | { ok: false; error: "refused"; code: string; message: string } | { ok: false; error: "failed" };

async function refusal(res: Response): Promise<CartFailure> {
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 404 || res.status === 409) {
    try {
      const body = (await res.json()) as { error?: { code?: unknown; message?: unknown } };
      if (typeof body.error?.message === "string" && typeof body.error.code === "string") return { ok: false, error: "refused", code: body.error.code, message: body.error.message };
    } catch {
      // Not the API's error shape: a plain failure.
    }
  }
  return { ok: false, error: "failed" };
}

/** `PUT /v1/cart/items/{listingId}` from the browser: the line set to `quantity`. */
export async function putCartItem(listingId: string, quantity: number, send: typeof fetch = fetch): Promise<{ ok: true } | CartFailure> {
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/cart/items/${encodeURIComponent(listingId)}`,
      { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ quantity }) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  return res.ok ? { ok: true } : refusal(res);
}

/** The order page's address: `/orders/BNH-0712-0001`. */
export const orderHref = (ref: string) => `/orders/${encodeURIComponent(ref)}`;
