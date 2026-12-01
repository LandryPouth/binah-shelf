import { SHOP_RULES } from "@binah/shared";
import { fetchWithSession } from "./session-client";

/**
 * The browser side of shops (story 03-01), through the site's own origin (`/api/v1/*`): the
 * API reads the session from its httpOnly cookies, never from an id sent here.
 */

export type City = (typeof SHOP_RULES.cities)[number];
export type ApplicationField = "name" | "city" | "district";
/** Keys of `onboarding.errors` in fr.json. */
export type ApplicationError =
  | "nameMissing"
  | "nameLong"
  | "nameInvalid"
  | "cityMissing"
  | "districtMissing"
  | "districtLong"
  | "emailNotConfirmed"
  | "exists"
  | "rateLimited"
  | "failed";

export type ApplicationOutcome =
  | { ok: true }
  | { ok: false; signedOut?: true; fields: Partial<Record<ApplicationField, ApplicationError>>; form?: ApplicationError };

type Values = { name: string; city: string; district: string };

const tidy = (value: string) => value.trim().replace(/\s+/g, " ");
/** As the API's slug: a name needs at least one letter or digit, accents included. */
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** The rules of `POST /v1/shop-application`, checked first; the API decides. */
export function checkApplication(values: Values): Partial<Record<ApplicationField, ApplicationError>> {
  const fields: Partial<Record<ApplicationField, ApplicationError>> = {};
  const name = tidy(values.name);
  if (!name) fields.name = "nameMissing";
  else if (name.length > SHOP_RULES.nameMax) fields.name = "nameLong";
  else if (!HAS_LETTER_OR_DIGIT.test(name)) fields.name = "nameInvalid";
  if (!(SHOP_RULES.cities as readonly string[]).includes(values.city)) fields.city = "cityMissing";
  const district = tidy(values.district);
  if (!district) fields.district = "districtMissing";
  else if (district.length > SHOP_RULES.districtMax) fields.district = "districtLong";
  return fields;
}

type ApiErrorBody = { error?: { code?: string } };

export async function submitApplication(values: Values, send: typeof fetch = fetch): Promise<ApplicationOutcome> {
  const fields = checkApplication(values);
  if (Object.keys(fields).length) return { ok: false, fields };
  let res: Response;
  try {
    res = await fetchWithSession(
      "/api/v1/shop-application",
      {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: tidy(values.name), city: values.city, district: tidy(values.district) }),
      },
      send,
    );
  } catch {
    return { ok: false, fields: {}, form: "failed" };
  }
  if (res.ok) return { ok: true };
  if (res.status === 401) return { ok: false, signedOut: true, fields: {} };
  if (res.status === 429) return { ok: false, fields: {}, form: "rateLimited" };
  const body = (await res.json().catch(() => ({}))) as ApiErrorBody;
  switch (body.error?.code) {
    case "EMAIL_NOT_CONFIRMED":
      return { ok: false, fields: {}, form: "emailNotConfirmed" };
    // Sent from another tab meanwhile: the page shows it once refreshed.
    case "APPLICATION_EXISTS":
      return { ok: false, fields: {}, form: "exists" };
    case "INVALID_SHOP_NAME":
      return { ok: false, fields: { name: "nameInvalid" } };
    default:
      return { ok: false, fields: {}, form: "failed" };
  }
}

export type ApproveOutcome = { ok: true } | { ok: false; error: "notPending" | "signedOut" | "failed" };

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
    // Already reviewed (409), or gone (404): the list is out of date either way.
    if (res.status === 409 || res.status === 404) return { ok: false, error: "notPending" };
    return { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
