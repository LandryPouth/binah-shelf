import type { ApiClient, CallbackRequest, PublicStore, QueuedShop, SellerStore, ShopApplication, FactsReportRow } from "@binah/openapi-client";
import { getTranslations } from "next-intl/server";
import { api } from "./api";
import { ADMIN_REFUSALS } from "./session-client";
import { DEFAULT_LOCALE, type Locale } from "./locale";

/**
 * Shops read on the server (story 03-01). The reader's application and the admin's queue are
 * fetched with the visitor's own client (`visitorApi()`): the API decides from their session.
 */

/**
 * The approved shop of `slug`, or null when the API answers 404 (unknown, or not approved). In
 * the page's language (story 12-06): its tagline and « À propos » come in it when translated.
 */
export async function getStore(slug: string, client: ApiClient = api, locale: Locale = DEFAULT_LOCALE): Promise<PublicStore | null> {
  const { data, response } = await client.GET("/v1/stores/{slug}", { params: { path: { slug }, header: { "accept-language": locale } }, cache: "no-store" });
  if (response.status === 404) return null;
  if (!data) throw new Error(`GET /v1/stores/${slug} failed with status ${response.status}`);
  return data;
}

export type MyApplication =
  | { kind: "none" }
  | { kind: "signedOut" }
  | { kind: "application"; application: ShopApplication };

/** The visitor's own shop application: none yet (404), or signed out since the guard (401). */
export async function getMyApplication(client: ApiClient): Promise<MyApplication> {
  const { data, response } = await client.GET("/v1/shop-application", { cache: "no-store" });
  if (response.status === 404) return { kind: "none" };
  if (response.status === 401) return { kind: "signedOut" };
  if (!data) throw new Error(`GET /v1/shop-application failed with status ${response.status}`);
  return { kind: "application", application: data };
}

export type PendingShops = { kind: "refused" } | { kind: "queue"; shops: QueuedShop[] };

/**
 * The shops waiting for the admin, oldest first. Refused (404 to anyone but an admin, signed out
 * included; 403 without the second factor, story 10-07): the layout's gate shows the 404 or the
 * code screen, so a refusal is an answer, not an error.
 */
export async function getPendingShops(client: ApiClient): Promise<PendingShops> {
  const { data, response } = await client.GET("/v1/admin/shop-applications", {
    params: { query: { status: "PENDING" } },
    cache: "no-store",
  });
  if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
  if (!data) throw new Error(`GET /v1/admin/shop-applications failed with status ${response.status}`);
  return { kind: "queue", shops: data.items };
}

/**
 * The callback requests waiting on the guichet (story 03-04), oldest first; null when the API
 * refuses (the shops' answer above already decided what the page shows).
 */
export async function getCallbackRequests(client: ApiClient): Promise<CallbackRequest[] | null> {
  const { data, response } = await client.GET("/v1/admin/callback-requests", { cache: "no-store" });
  if (ADMIN_REFUSALS.has(response.status)) return null;
  if (!data) throw new Error(`GET /v1/admin/callback-requests failed with status ${response.status}`);
  return data.items;
}

/** The guichet's « Fiche à corriger » rows (story 15-07): one per ISBN with open reports; null: not an admin. */
export async function getFactsReports(client: ApiClient): Promise<FactsReportRow[] | null> {
  const { data, response } = await client.GET("/v1/admin/isbn-facts/reports", { cache: "no-store" });
  if (response.status === 401 || response.status === 403) return null;
  if (!data) throw new Error(`GET /v1/admin/isbn-facts/reports failed with status ${response.status}`);
  return data.items;
}

/** The French name of a city (« Yaoundé »), from the search's filter labels: one list for both. */
export async function cityNames(): Promise<(city: string) => string> {
  const filters = await getTranslations("search.filters");
  return (city) => filters(`cities.${city as "YAOUNDE"}`);
}

export type MyStorefront = { kind: "signedOut" } | { kind: "forbidden" } | { kind: "none" } | { kind: "store"; store: SellerStore };

/**
 * « Ma vitrine » (stories 03-07, 04-11): the seller's approved shop as it is live, from
 * `@Roles('SELLER', 'ADMIN')` with the visitor's cookies; none yet (404 `NO_STORE`), the session
 * gone (401), or not a seller (403: the layout already shows « réservé »).
 */
export async function getMyStorefront(client: ApiClient): Promise<MyStorefront> {
  const { data, response } = await client.GET("/v1/seller/store", { cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403) return { kind: "forbidden" };
  if (response.status === 404) return { kind: "none" };
  if (!data) throw new Error(`GET /v1/seller/store failed with status ${response.status}`);
  return { kind: "store", store: data };
}

export type MySuspension = { since: string; reason: string } | null;

/**
 * Why the seller's shop is suspended and since when (story 10-03), from `@Roles('SELLER', 'ADMIN')`
 * with the visitor's cookies; null when it is not (404 `NOT_SUSPENDED`), and on 401/403 (the page's
 * own read already answers the session and the role). Any other answer is a failure, thrown: an API
 * outage never passes for « no shop yet » (review 10-03 P3).
 */
export async function getMySuspension(client: ApiClient): Promise<MySuspension> {
  const { data, response } = await client.GET("/v1/seller/store/suspension", { cache: "no-store" });
  if (response.status === 404 || response.status === 401 || response.status === 403) return null;
  if (!data) throw new Error(`GET /v1/seller/store/suspension failed with status ${response.status}`);
  return data;
}
