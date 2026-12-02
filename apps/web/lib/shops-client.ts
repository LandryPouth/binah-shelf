import type { ShopApplication } from "@binah/openapi-client";
import {
  SHOP_REQUIRED_FIELDS,
  SHOP_RULES,
  SHOP_TEXT_FORBIDDEN,
  type ShopActivityType,
  type ShopProfileField,
  type ShopSpeciality,
  shopNameHasSlug,
} from "@binah/shared";
import { fetchWithSession } from "./session-client";

/**
 * The browser side of shops (stories 03-01, 03-03), through the site's own origin (`/api/v1/*`): the
 * API reads the session from its httpOnly cookies, never from an id sent here.
 */

export type City = (typeof SHOP_RULES.cities)[number];
export type ApplicationField = ShopProfileField;
/** Keys of `onboarding.errors` in fr.json. */
export type ApplicationError =
  | "nameMissing"
  | "nameLong"
  | "nameInvalid"
  | "nameHidden"
  | "taglineMissing"
  | "taglineLong"
  | "taglineHidden"
  | "cityMissing"
  | "districtMissing"
  | "districtLong"
  | "districtHidden"
  | "addressMissing"
  | "addressLong"
  | "addressHidden"
  | "specialitiesMissing"
  | "activityTypeMissing"
  | "emailNotConfirmed"
  | "phoneMissing"
  | "phoneNotVerified"
  | "phoneInUse"
  | "locked"
  | "rateLimited"
  | "failed";

export type FieldErrors = Partial<Record<ApplicationField, ApplicationError>>;

/** The profile of step 2 (board Vendeur-inscription), as the form holds it. */
export type ShopProfile = {
  name: string;
  tagline: string;
  city: string;
  district: string;
  address: string;
  specialities: ShopSpeciality[];
  activityType: ShopActivityType | null;
};

export const EMPTY_PROFILE: ShopProfile = { name: "", tagline: "", city: "", district: "", address: "", specialities: [], activityType: null };

/** The draft's fields from the API's application (its nulls as empty fields). */
export function profileOf(application: ShopApplication): ShopProfile {
  return {
    name: application.name,
    tagline: application.tagline ?? "",
    city: application.city,
    district: application.district,
    address: application.address ?? "",
    specialities: application.specialities,
    activityType: application.activityType,
  };
}

/** Whether the profile holds every field the send needs (`SHOP_REQUIRED_FIELDS`), as the API judges. */
export const profileComplete = (profile: ShopProfile) => Object.keys(checkProfile(profile)).length === 0;

export const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

/** A required text of at most `max` characters, with no hidden character. */
function checkText(value: string, max: number, field: "name" | "tagline" | "district" | "address"): ApplicationError | undefined {
  const text = tidy(value);
  if (!text) return `${field}Missing`;
  if (text.length > max) return `${field}Long`;
  if (SHOP_TEXT_FORBIDDEN.test(text)) return `${field}Hidden`;
  return undefined;
}

/** The rules of the draft and of its send, checked first, in the form's order; the API decides. */
export function checkProfile(values: ShopProfile): FieldErrors {
  const found: FieldErrors = {
    name: checkText(values.name, SHOP_RULES.nameMax, "name"),
    tagline: checkText(values.tagline, SHOP_RULES.taglineMax, "tagline"),
    city: (SHOP_RULES.cities as readonly string[]).includes(values.city) ? undefined : "cityMissing",
    district: checkText(values.district, SHOP_RULES.districtMax, "district"),
    address: checkText(values.address, SHOP_RULES.addressMax, "address"),
    specialities: values.specialities.length ? undefined : "specialitiesMissing",
    activityType: values.activityType ? undefined : "activityTypeMissing",
  };
  // As the API's slug: at least one Latin letter (accents included) or digit.
  if (!found.name && !shopNameHasSlug(tidy(values.name))) found.name = "nameInvalid";
  return Object.fromEntries(SHOP_REQUIRED_FIELDS.flatMap((field) => (found[field] ? [[field, found[field]]] : []))) as FieldErrors;
}

type ApiErrorBody = { error?: { code?: string; details?: unknown } };

/** The fields a refusal names (`details: [{ field, rules }]`), each with `suffix`'s error. */
function namedFields(details: unknown, suffix: "Hidden" | "Missing"): FieldErrors {
  const named = Array.isArray(details) ? details.map((d) => (d as { field?: unknown })?.field) : [];
  const fields: FieldErrors = {};
  for (const field of SHOP_REQUIRED_FIELDS) {
    if (!named.includes(field)) continue;
    const key = `${field}${suffix}`;
    fields[field] = (["specialities", "activityType", "city"].includes(field) ? `${field}Missing` : key) as ApplicationError;
  }
  return fields;
}

export type SaveOutcome =
  | { ok: true; application: ShopApplication }
  | { ok: false; signedOut?: true; fields: FieldErrors; form?: ApplicationError };

async function call(path: string, method: "POST" | "PATCH", body: unknown, send: typeof fetch): Promise<Response | null> {
  try {
    return await fetchWithSession(
      `/api/v1/shop-application${path}`,
      { method, credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      send,
    );
  } catch {
    return null;
  }
}

/** The answers both calls share: signed out, too fast, already sent, and the texts refused. */
async function refusal(res: Response | null): Promise<{ ok: false; signedOut?: true; fields: FieldErrors; form?: ApplicationError; code?: string }> {
  if (!res) return { ok: false, fields: {}, form: "failed" };
  if (res.status === 401) return { ok: false, signedOut: true, fields: {} };
  if (res.status === 429) return { ok: false, fields: {}, form: "rateLimited" };
  const body = (await res.json().catch(() => ({}))) as ApiErrorBody;
  const code = body.error?.code;
  switch (code) {
    // Sent from another tab meanwhile, or reviewed: the page shows where it stands once refreshed.
    case "APPLICATION_LOCKED":
      return { ok: false, fields: {}, form: "locked", code };
    case "INVALID_SHOP_NAME":
      return { ok: false, fields: { name: "nameInvalid" }, code };
    case "INVALID_SHOP_TEXT":
      return { ok: false, fields: namedFields(body.error?.details, "Hidden"), code };
    case "APPLICATION_INCOMPLETE":
      return { ok: false, fields: namedFields(body.error?.details, "Missing"), code };
    default:
      return { ok: false, fields: {}, form: "failed", code };
  }
}

/**
 * Saves the draft (story 03-03): `POST` creates it at step 2's first « Continuer », `PATCH`
 * saves it after. A draft created meanwhile in another tab (`APPLICATION_EXISTS`) is saved
 * instead, and one gone (`NO_APPLICATION`) is created again: the last write wins.
 */
export async function saveDraft(values: ShopProfile, exists: boolean, send: typeof fetch = fetch): Promise<SaveOutcome> {
  const fields = checkProfile(values);
  if (Object.keys(fields).length) return { ok: false, fields };
  const body = {
    name: tidy(values.name),
    tagline: tidy(values.tagline),
    city: values.city,
    district: tidy(values.district),
    address: tidy(values.address),
    specialities: values.specialities,
    activityType: values.activityType,
  };
  let res = await call("", exists ? "PATCH" : "POST", body, send);
  if (res && res.status === 409 && !exists) {
    const code = ((await res.clone().json().catch(() => ({}))) as ApiErrorBody).error?.code;
    if (code === "APPLICATION_EXISTS") res = await call("", "PATCH", body, send);
  } else if (res && res.status === 404 && exists) res = await call("", "POST", body, send);
  if (res?.ok) return { ok: true, application: (await res.json()) as ShopApplication };
  const { code: _code, ...outcome } = await refusal(res);
  return outcome;
}

export type SubmitOutcome = SaveOutcome;

/** « Envoyer ma demande »: the draft sent with the verified number (story 03-02); the API checks every field again. */
export async function submitApplication(phone: string | null, send: typeof fetch = fetch): Promise<SubmitOutcome> {
  if (!phone) return { ok: false, fields: {}, form: "phoneMissing" };
  const res = await call("/submit", "POST", { phone }, send);
  if (res?.ok) return { ok: true, application: (await res.json()) as ShopApplication };
  const outcome = await refusal(res);
  switch (outcome.code) {
    case "EMAIL_NOT_CONFIRMED":
      return { ok: false, fields: {}, form: "emailNotConfirmed" };
    // The verification is older than 30 days, or was for another number: verify again.
    case "PHONE_NOT_VERIFIED":
    case "INVALID_PHONE":
      return { ok: false, fields: {}, form: "phoneNotVerified" };
    case "PHONE_IN_USE":
      return { ok: false, fields: {}, form: "phoneInUse" };
    default: {
      const { code: _code, ...rest } = outcome;
      return rest;
    }
  }
}

export type ApproveOutcome = { ok: true } | { ok: false; error: "notPending" | "ownerGone" | "signedOut" | "failed" };

/** « Valider » on the guichet. `@Roles('ADMIN')` decides on the API. */
export async function approveShop(id: string, send: typeof fetch = fetch): Promise<ApproveOutcome> {
  try {
    const res = await fetchWithSession(
      `/api/v1/admin/shop-applications/${encodeURIComponent(id)}/approve`,
      { method: "POST", credentials: "same-origin" },
      send,
    );
    if (res.ok) return { ok: true };
    if (res.status === 401) return { ok: false, error: "signedOut" };
    if (res.status === 409) {
      const body = (await res.json().catch(() => ({}))) as ApiErrorBody;
      // The owner deleted their account: nothing was approved, and the admin is told why.
      if (body.error?.code === "OWNER_GONE") return { ok: false, error: "ownerGone" };
      // Already reviewed (`NOT_PENDING`): the list is out of date.
      return { ok: false, error: "notPending" };
    }
    // Gone (404): the list is out of date too.
    if (res.status === 404) return { ok: false, error: "notPending" };
    return { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
