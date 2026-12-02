import { SHOP_RULES, SHOP_TEXT_FORBIDDEN, shopNameHasSlug } from "@binah/shared";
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
  | "nameHidden"
  | "cityMissing"
  | "districtMissing"
  | "districtLong"
  | "districtHidden"
  | "emailNotConfirmed"
  | "phoneMissing"
  | "phoneNotVerified"
  | "phoneInUse"
  | "exists"
  | "rateLimited"
  | "failed";

export type ApplicationOutcome =
  | { ok: true }
  | { ok: false; signedOut?: true; fields: Partial<Record<ApplicationField, ApplicationError>>; form?: ApplicationError };

type Values = { name: string; city: string; district: string };
/** The shop's number, verified by WhatsApp code first (story 03-02): E.164, or null before. */
type Sent = Values & { phone: string | null };

const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

/** The rules of `POST /v1/shop-application`, checked first; the API decides. */
export function checkApplication(values: Values): Partial<Record<ApplicationField, ApplicationError>> {
  const fields: Partial<Record<ApplicationField, ApplicationError>> = {};
  const name = tidy(values.name);
  if (!name) fields.name = "nameMissing";
  else if (name.length > SHOP_RULES.nameMax) fields.name = "nameLong";
  else if (SHOP_TEXT_FORBIDDEN.test(name)) fields.name = "nameHidden";
  // As the API's slug: at least one Latin letter (accents included) or digit.
  else if (!shopNameHasSlug(name)) fields.name = "nameInvalid";
  if (!(SHOP_RULES.cities as readonly string[]).includes(values.city)) fields.city = "cityMissing";
  const district = tidy(values.district);
  if (!district) fields.district = "districtMissing";
  else if (district.length > SHOP_RULES.districtMax) fields.district = "districtLong";
  else if (SHOP_TEXT_FORBIDDEN.test(district)) fields.district = "districtHidden";
  return fields;
}

type ApiErrorBody = { error?: { code?: string; details?: unknown } };

/** The fields an `INVALID_SHOP_TEXT` refusal names (`details: [{ field, rules }]`). */
function hiddenFields(details: unknown): Partial<Record<ApplicationField, ApplicationError>> {
  const named = Array.isArray(details) ? details.map((d) => (d as { field?: unknown })?.field) : [];
  const fields: Partial<Record<ApplicationField, ApplicationError>> = {};
  if (named.includes("district")) fields.district = "districtHidden";
  if (named.includes("name") || !fields.district) fields.name = "nameHidden";
  return fields;
}

export async function submitApplication(values: Sent, send: typeof fetch = fetch): Promise<ApplicationOutcome> {
  const fields = checkApplication(values);
  if (Object.keys(fields).length) return { ok: false, fields };
  if (!values.phone) return { ok: false, fields: {}, form: "phoneMissing" };
  let res: Response;
  try {
    res = await fetchWithSession(
      "/api/v1/shop-application",
      {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: tidy(values.name), city: values.city, district: tidy(values.district), phone: values.phone }),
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
    // The verification is older than 30 days, or was for another number: verify again.
    case "PHONE_NOT_VERIFIED":
    case "INVALID_PHONE":
      return { ok: false, fields: {}, form: "phoneNotVerified" };
    case "PHONE_IN_USE":
      return { ok: false, fields: {}, form: "phoneInUse" };
    case "INVALID_SHOP_NAME":
      return { ok: false, fields: { name: "nameInvalid" } };
    case "INVALID_SHOP_TEXT":
      return { ok: false, fields: hiddenFields(body.error.details) };
    default:
      return { ok: false, fields: {}, form: "failed" };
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
