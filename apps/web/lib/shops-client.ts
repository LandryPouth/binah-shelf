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
import { CONTACT_KINDS, contactProblem, SHOP_NAME_CONTACT_KINDS } from "./plain-text-guard";
import { type ContactError, refusedContact } from "./seller-listings";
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
  /** Story 14-02: a contact detail in the name, tagline or address, said with `contactGuard.<reason>`. */
  | ContactError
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

/** A text of at most `max` characters, with no hidden character; required unless `optional`. */
function checkText(value: string, max: number, field: "name" | "tagline" | "district" | "address", optional = false): ApplicationError | undefined {
  const text = tidy(value);
  if (!text) return optional ? undefined : `${field}Missing`;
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

/**
 * The rules a draft must meet to be saved half-filled (review 1): every text within its length
 * and with no hidden character, a name the API can make a slug of; the name, the city and the
 * district only to create it (`creating`). What is missing waits for the send (`checkProfile`).
 */
export function checkDraft(values: ShopProfile, creating: boolean): FieldErrors {
  const full = checkProfile(values);
  const found = Object.entries(full).filter(([field, error]) => {
    if (!error.endsWith("Missing")) return true;
    return creating && ["name", "city", "district"].includes(field);
  });
  return Object.fromEntries(found) as FieldErrors;
}

/** What creates the draft: without them, no `POST`. */
const CREATES = ["name", "city", "district"] as const;

/** Whether a draft can be created from step 2 now: a name, a city and a district, valid. */
export const draftCreatable = (values: ShopProfile) => CREATES.every((field) => !checkDraft(values, true)[field]);

/**
 * What a save sends: the texts tidied, an empty sentence or address clearing them; a field in
 * `left` (refused by `checkDraft`: too long, a hidden character, a name or a district emptied,
 * which the API never clears) is left out, the stored value kept. No activity chosen: left out.
 */
function draftBody(values: ShopProfile, left: FieldErrors) {
  const body = {
    name: tidy(values.name),
    tagline: tidy(values.tagline),
    city: values.city,
    district: tidy(values.district),
    address: tidy(values.address),
    specialities: values.specialities,
    ...(values.activityType && { activityType: values.activityType }),
  };
  return Object.fromEntries(Object.entries(body).filter(([field]) => !(field in left)));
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
  /** `unsaved`: the fields left out of the save, with their error (review 2). */
  | { ok: true; application: ShopApplication; unsaved?: FieldErrors }
  | { ok: false; signedOut?: true; fields: FieldErrors; form?: ApplicationError };

async function call(path: string, method: "POST" | "PATCH", body: unknown, send: typeof fetch, keepalive = false, locale?: string): Promise<Response | null> {
  try {
    return await fetchWithSession(
      `/api/v1/shop-application${path}`,
      {
        method,
        credentials: "same-origin",
        headers: { "content-type": "application/json", ...(locale && { "accept-language": locale }) },
        body: JSON.stringify(body),
        ...(keepalive && { keepalive }),
      },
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
    // Story 14-02: a contact detail in the tagline, said in the page's language under the field.
    case "VALIDATION_FAILED": {
      // The name, district and address too (owner, 12/12/2026; review 14-02 round 3).
      const fields: FieldErrors = {};
      for (const field of ["name", "tagline", "district", "address"] as const) {
        const contact = refusedContact(body.error?.details, field);
        if (contact) fields[field] = contact;
      }
      return Object.keys(fields).length ? { ok: false, fields, code } : { ok: false, fields: {}, form: "failed", code };
    }
    default:
      return { ok: false, fields: {}, form: "failed", code };
  }
}

/**
 * Saves the draft (story 03-03), half-filled or not (review 1): `POST` creates it once step 2
 * holds a valid name, city and district, `PATCH` saves it after (autosave and « Continuer »).
 * A field `checkDraft` refuses is left out and named in `unsaved` (review 2: never dropped
 * silently). A draft created meanwhile in another tab (`APPLICATION_EXISTS`) is saved instead,
 * and one gone (`NO_APPLICATION`) is created again: the last write wins. `keepalive` lets the
 * request outlive the page (a tab closed, the app switched). `locale`: the page's language, sent as
 * `accept-language`, the tagline's language when the account has none (story 12-06, review 1).
 */
export async function saveDraft(
  values: ShopProfile,
  exists: boolean,
  send: typeof fetch = fetch,
  { keepalive = false, locale }: { keepalive?: boolean; locale?: string } = {},
): Promise<SaveOutcome> {
  const unsaved = checkDraft(values, true);
  // Story 14-02: a name, tagline, district or address with a contact detail is left out of the draft and
  // named, like a field the form refuses, so the rest still saves (a name blocks the creation).
  for (const [field, kinds] of [
    ["name", SHOP_NAME_CONTACT_KINDS],
    ["tagline", CONTACT_KINDS],
    ["district", CONTACT_KINDS],
    ["address", CONTACT_KINDS],
  ] as const) {
    const contact = contactProblem(values[field], { kinds });
    if (contact && !unsaved[field]) unsaved[field] = `contact:${contact}`;
  }
  const blocking = Object.fromEntries(Object.entries(unsaved).filter(([field]) => (CREATES as readonly string[]).includes(field))) as FieldErrors;
  if (!exists && Object.keys(blocking).length) return { ok: false, fields: blocking };
  const body = draftBody(values, unsaved);
  let res = await call("", exists ? "PATCH" : "POST", body, send, keepalive, locale);
  if (res && res.status === 409 && !exists) {
    const code = ((await res.clone().json().catch(() => ({}))) as ApiErrorBody).error?.code;
    if (code === "APPLICATION_EXISTS") res = await call("", "PATCH", body, send, keepalive, locale);
  } else if (res && res.status === 404 && exists) {
    if (Object.keys(blocking).length) return { ok: false, fields: blocking };
    res = await call("", "POST", body, send, keepalive, locale);
  }
  if (res?.ok) return { ok: true, application: (await res.json()) as ShopApplication, unsaved };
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

/**
 * « Modifier ma demande » after a refusal (story 03-04): the application is a draft again, the
 * reason kept; the steps follow. `locked` when it is no longer refused (another tab, meanwhile).
 */
export async function reopenApplication(send: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; signedOut?: true; form: ApplicationError }> {
  const res = await call("/reopen", "POST", {}, send);
  if (res?.ok) return { ok: true };
  if (res?.status === 401) return { ok: false, signedOut: true, form: "failed" };
  if (res?.status === 409) return { ok: false, form: "locked" };
  return { ok: false, form: "failed" };
}

/** The caller's suspension, as « Ma boutique » reads it (story 10-03): since when and why, or null (not suspended, or unreadable). */
export async function readMySuspension(send: typeof fetch = fetch): Promise<{ since: string; reason: string } | null> {
  try {
    const res = await fetchWithSession("/api/v1/seller/store/suspension", { credentials: "same-origin", cache: "no-store" }, send);
    if (!res.ok) return null;
    const body = (await res.json()) as { since?: unknown; reason?: unknown };
    return typeof body.since === "string" && typeof body.reason === "string" ? { since: body.since, reason: body.reason } : null;
  } catch {
    return null;
  }
}
