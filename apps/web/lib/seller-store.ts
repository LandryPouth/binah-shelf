import type { ProposedChanges, StoreChangeField, StoreProfile } from "@binah/openapi-client";
import {
  SHOP_REVIEW_RULES,
  SHOP_RULES,
  STORE_ABOUT_FORBIDDEN,
  STORE_CHANGE_RULES,
  SHOP_TEXT_FORBIDDEN,
  type ShopActivityType,
  type ShopSpeciality,
  tidyAbout,
} from "@binah/shared";
import { fetchWithSession } from "./session-client";
import { type ApplicationError, checkProfile, tidy } from "./shops-client";

/**
 * « Ma vitrine » in the browser (story 03-07): the storefront's edits as the page holds them, the
 * change request they make, and its calls through the site's own origin (`/api/v1/seller/*`). The
 * API reads the shop from the session's cookies, never from an id sent here, and checks every
 * rule again.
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

/** The proposed values of a request applied over the live ones: what the shop will look like. */
export function withProposed(store: StoreProfile, proposed: ProposedChanges): StorefrontValues {
  return valuesOf({ ...store, ...proposed } as StoreProfile);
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

/** The fields of `values` that differ from the live shop, in the storefront's order: the « · N » of the send button. */
export function changedFields(live: StoreProfile, values: StorefrontValues): StoreChangeField[] {
  const before = valuesOf(live);
  return STORE_CHANGE_RULES.fields.filter((field) => kept(field, before) !== kept(field, values));
}

/** What a send holds: only the changed fields, as the API keeps them. */
export function changesOf(live: StoreProfile, values: StorefrontValues): ProposedChanges {
  const changes: Record<string, unknown> = {};
  for (const field of changedFields(live, values)) {
    if (field === "specialities") changes.specialities = values.specialities;
    else if (field === "city" || field === "activityType") changes[field] = values[field];
    else changes[field] = kept(field, values);
  }
  return changes as ProposedChanges;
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

/** The reason as the API keeps it: trimmed, spaces collapsed. */
export function reasonFits(value: string): boolean {
  const { length } = tidy(value);
  return length >= SHOP_REVIEW_RULES.reasonMin && length <= SHOP_REVIEW_RULES.reasonMax;
}

/** Keys of `storefront.send.errors`. */
export type SendError = "pending" | "noChange" | "invalid" | "nameInvalid" | "noStore" | "signedOut" | "failed";
export type CancelError = "none" | "signedOut" | "failed";

type ApiErrorBody = { error?: { code?: string } };

async function call(path: string, method: "POST" | "DELETE", body: unknown, send: typeof fetch): Promise<Response | null> {
  try {
    return await fetchWithSession(
      `/api/v1/seller/store/${path}`,
      {
        method,
        credentials: "same-origin",
        ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      },
      send,
    );
  } catch {
    return null;
  }
}

/** « Envoyer pour validation »: the changed fields and the reason. */
export async function sendChangeRequest(changes: ProposedChanges, reason: string, send: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; error: SendError }> {
  const res = await call("change-requests", "POST", { changes, reason: tidy(reason) }, send);
  if (!res) return { ok: false, error: "failed" };
  if (res.ok) return { ok: true };
  if (res.status === 401) return { ok: false, error: "signedOut" };
  const code = ((await res.json().catch(() => ({}))) as ApiErrorBody).error?.code;
  switch (code) {
    case "CHANGE_PENDING":
      return { ok: false, error: "pending" };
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

/** « Annuler la demande ». */
export async function cancelChangeRequest(send: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; error: CancelError }> {
  const res = await call("change-requests/current", "DELETE", undefined, send);
  if (!res) return { ok: false, error: "failed" };
  if (res.ok) return { ok: true };
  if (res.status === 401) return { ok: false, error: "signedOut" };
  // Decided meanwhile, or already cancelled: the page shows where it stands once refreshed.
  if (res.status === 404) return { ok: false, error: "none" };
  return { ok: false, error: "failed" };
}
