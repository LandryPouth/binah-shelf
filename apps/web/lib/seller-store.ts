import type { SellerStore, StoreChanges, StoreProfile } from "@binah/openapi-client";
import {
  SHOP_RULES,
  STORE_ABOUT_FORBIDDEN,
  STORE_CHANGE_RULES,
  SHOP_TEXT_FORBIDDEN,
  type ShopActivityType,
  type ShopSpeciality,
  type StoreChangeField,
  tidyAbout,
} from "@binah/shared";
import type { ContactReason } from "./plain-text-guard";
import { refusedContact } from "./seller-listings";
import { fetchWithSession } from "./session-client";
import { type ApplicationError, checkProfile, tidy } from "./shops-client";

/**
 * « Ma vitrine » in the browser (stories 03-07, 04-11): the storefront's edits as the page holds
 * them, the change they make, and its call through the site's own origin (`PATCH
 * /api/v1/seller/store`), online at once. The API reads the shop from the session's cookies, never
 * from an id sent here, and checks every rule again.
 */

/** What the storefront edits, as its fields hold it (`about` and `hours` empty when the shop has none). */
export type StorefrontValues = {
  name: string;
  tagline: string;
  about: string;
  city: string;
  district: string;
  address: string;
  hours: string;
  specialities: ShopSpeciality[];
  activityType: ShopActivityType | null;
};

/** Keys of `storefront.errors` (about, hours) and `onboarding.errors` (the application's fields, 03-03). */
export type StorefrontError = ApplicationError | "aboutLong" | "aboutHidden" | "hoursLong" | "hoursHidden";
export type StorefrontErrors = Partial<Record<StoreChangeField, StorefrontError>>;

export function valuesOf(store: StoreProfile): StorefrontValues {
  return {
    name: store.name,
    tagline: store.tagline ?? "",
    about: store.about ?? "",
    city: store.city,
    district: store.district,
    address: store.address ?? "",
    hours: store.hours ?? "",
    specialities: [...store.specialities],
    activityType: store.activityType,
  };
}

/** A field's value as the API keeps it: texts tidied, an emptied `about` or `hours` null, specialities in the board's order. */
function kept(field: StoreChangeField, values: StorefrontValues): unknown {
  switch (field) {
    case "about":
      return tidyAbout(values.about) || null;
    case "hours":
      return tidy(values.hours) || null;
    case "specialities":
      return values.specialities.slice().sort((a, b) => order(a) - order(b)).join();
    case "city":
    case "activityType":
      return values[field];
    default:
      return tidy(values[field]);
  }
}
const order = (s: ShopSpeciality) => SHOP_RULES.specialities.indexOf(s);

/** The fields of `values` that differ from the live shop, in the storefront's order: the « · N » of « Publier les changements ». */
export function changedFields(live: StoreProfile, values: StorefrontValues): StoreChangeField[] {
  const before = valuesOf(live);
  return STORE_CHANGE_RULES.fields.filter((field) => kept(field, before) !== kept(field, values));
}

/**
 * `current` moved onto a new live shop (review 1 of 04-11, P2-1 and P3-4): a field the seller
 * changed since `base` keeps their value, any other takes `server`'s. After a publish, `base` is
 * what was sent; when the page brings a newer shop, it is the shop the edits started from.
 */
export function rebaseValues(current: StorefrontValues, base: StorefrontValues, server: StoreProfile): StorefrontValues {
  const fresh = valuesOf(server);
  const out = { ...fresh };
  for (const field of STORE_CHANGE_RULES.fields) if (kept(field, current) !== kept(field, base)) (out as Record<string, unknown>)[field] = current[field];
  return out;
}

/** What a publish holds: only the changed fields, as the API keeps them. */
export function changesOf(live: StoreProfile, values: StorefrontValues): StoreChanges {
  const changes: Record<string, unknown> = {};
  for (const field of changedFields(live, values)) {
    if (field === "specialities") changes.specialities = values.specialities;
    else if (field === "city" || field === "activityType") changes[field] = values[field];
    else changes[field] = kept(field, values);
  }
  return changes as StoreChanges;
}

/** The storefront's rules, checked first; the API decides. The application's fields keep 03-03's rules. */
export function checkValues(values: StorefrontValues): StorefrontErrors {
  const found: StorefrontErrors = { ...checkProfile(values) };
  const about = tidyAbout(values.about);
  if (about.length > STORE_CHANGE_RULES.aboutMax) found.about = "aboutLong";
  else if (STORE_ABOUT_FORBIDDEN.test(about)) found.about = "aboutHidden";
  const hours = tidy(values.hours);
  if (hours.length > STORE_CHANGE_RULES.hoursMax) found.hours = "hoursLong";
  else if (SHOP_TEXT_FORBIDDEN.test(hours)) found.hours = "hoursHidden";
  return found;
}

/** Keys of `storefront.publish.errors`. */
export type PublishError = "noChange" | "invalid" | "nameInvalid" | "noStore" | "signedOut" | "failed";

type ApiErrorBody = { error?: { code?: string; details?: unknown } };

/** Story 14-02: the API refused a contact detail in one of the shop's texts. */
export type ContactRefusal = { ok: false; error: "contact"; field: "name" | "tagline" | "about" | "district" | "address" | "hours"; reason: ContactReason };

/**
 * « Publier les changements »: the changed fields, online at once; the shop as it is now live.
 * `locale`: the page's language, sent as `accept-language` so the API stores the texts' language
 * from the page when the account has none (story 12-06, review 1), never the browser's setting.
 */
export async function publishStorefront(
  changes: StoreChanges,
  send: typeof fetch = fetch,
  { locale }: { locale?: string } = {},
): Promise<{ ok: true; store: SellerStore } | { ok: false; error: PublishError } | ContactRefusal> {
  let res: Response;
  try {
    res = await fetchWithSession(
      "/api/v1/seller/store",
      {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json", ...(locale && { "accept-language": locale }) },
        body: JSON.stringify({ changes }),
      },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  // A 2xx that is not the shop (a proxy's page, a cut answer): failed, never a throw.
  if (res.ok) {
    try {
      return { ok: true, store: (await res.json()) as SellerStore };
    } catch {
      return { ok: false, error: "failed" };
    }
  }
  if (res.status === 401) return { ok: false, error: "signedOut" };
  const body = (await res.json().catch(() => ({}))) as ApiErrorBody;
  const code = body.error?.code;
  if (code === "VALIDATION_FAILED") {
    for (const field of ["name", "tagline", "about", "district", "address", "hours"] as const) {
      const contact = refusedContact(body.error?.details, `changes.${field}`);
      if (contact) return { ok: false, error: "contact", field, reason: contact.slice("contact:".length) as ContactReason };
    }
  }
  switch (code) {
    case "NO_CHANGE":
      return { ok: false, error: "noChange" };
    case "INVALID_SHOP_NAME":
      return { ok: false, error: "nameInvalid" };
    case "VALIDATION_FAILED":
      return { ok: false, error: "invalid" };
    case "NO_STORE":
      return { ok: false, error: "noStore" };
    default:
      return { ok: false, error: "failed" };
  }
}
