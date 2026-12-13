import type { ApiClient, City, PublicStoreList, StockCondition, StoreSpeciality } from "@binah/openapi-client";
import { SEARCH_FILTERS } from "@binah/shared";
import { api } from "./api";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import { routes } from "./navigation";

/**
 * The public bookshops list (story 03-05, boards Libraires): its filters as the address carries
 * them (`/stores?city=DOUALA&condition=USED`), and its data. The API checks them again; the web
 * only builds values it accepts, and drops any other from an edited link.
 */
export type StoresFilters = { city: City | null; condition: StockCondition | null; speciality: StoreSpeciality | null };

export const NO_STORES_FILTERS: StoresFilters = { city: null, condition: null, speciality: null };

/** The chips after the cities (board Libraires): « Neuf », « Occasion » (what is in stock), « Scolaire » (what the shop says it sells). */
export const STORE_CHIPS = [
  { key: "NEW", filter: { condition: "NEW" } },
  { key: "USED", filter: { condition: "USED" } },
  { key: "SCOLAIRE", filter: { speciality: "SCOLAIRE" } },
] as const satisfies ReadonlyArray<{ key: string; filter: Partial<StoresFilters> }>;

const CONDITIONS: readonly StockCondition[] = ["NEW", "USED"];
const SPECIALITIES: readonly StoreSpeciality[] = ["SCOLAIRE"];

type Params = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const oneOf = <T extends string>(value: string | undefined, list: readonly T[]): T | null =>
  value !== undefined && (list as readonly string[]).includes(value) ? (value as T) : null;

export function readStoresFilters(params: Params): StoresFilters {
  return {
    city: oneOf(first(params.city), SEARCH_FILTERS.cities),
    condition: oneOf(first(params.condition), CONDITIONS),
    speciality: oneOf(first(params.speciality), SPECIALITIES),
  };
}

/** The address of `/stores` with `filters`, its parameters in a fixed order. */
export function storesHref(filters: StoresFilters): string {
  const query = new URLSearchParams();
  if (filters.city) query.set("city", filters.city);
  if (filters.condition) query.set("condition", filters.condition);
  if (filters.speciality) query.set("speciality", filters.speciality);
  const text = query.toString();
  return text ? `${routes.stores}?${text}` : routes.stores;
}

/** A shop's page. */
export function storeHref(slug: string): string {
  return `${routes.stores}/${encodeURIComponent(slug)}`;
}

/**
 * The approved shops `filters` keep, and the city counts for the chips. Throws when the API fails.
 * In the page's language (story 12-06): a tagline comes translated once the shop's page was read in it.
 */
export async function getStores(filters: StoresFilters, client: ApiClient = api, locale: Locale = DEFAULT_LOCALE): Promise<PublicStoreList> {
  const { data, response } = await client.GET("/v1/stores", {
    params: {
      header: { "accept-language": locale },
      query: {
        ...(filters.city && { city: filters.city }),
        ...(filters.condition && { condition: filters.condition }),
        ...(filters.speciality && { speciality: filters.speciality }),
      },
    },
    cache: "no-store",
  });
  if (!data) throw new Error(`GET /v1/stores failed with status ${response.status}`);
  return data;
}
