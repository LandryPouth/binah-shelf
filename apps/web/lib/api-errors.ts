import { API_ERROR_CODES } from "@binah/shared";

/**
 * What the API answers on a refusal, as the web keeps it: the stable `code`, its `details`, the
 * request id, and the status when known. Never the API's French `message` (story 12-02, R1).
 */
export type ApiFailure = { code?: string; details?: unknown; requestId?: string; status?: number };

/** A translator of the whole catalogue (`useTranslations()` / `getTranslations()` without a namespace). */
export type Translate = {
  (key: string, values?: Record<string, string | number>): string;
  has(key: string): boolean;
};

const KNOWN = new Set<string>(API_ERROR_CODES);

/** Reads `{ error: { code, details, requestId } }` from an answer's body; anything else gives an empty failure. */
export function readApiFailure(body: unknown, status?: number): ApiFailure {
  const error = (body as { error?: { code?: unknown; details?: unknown; requestId?: unknown } } | null)?.error;
  return {
    ...(typeof error?.code === "string" && { code: error.code }),
    ...(error?.details !== undefined && { details: error.details }),
    ...(typeof error?.requestId === "string" && { requestId: error.requestId }),
    ...(status !== undefined && { status }),
  };
}

/** The values a code's sentence may use: the top-level numbers and texts of `details`. */
function valuesOf(details: unknown): Record<string, string | number> {
  if (!details || typeof details !== "object" || Array.isArray(details)) return {};
  return Object.fromEntries(Object.entries(details).filter(([, value]) => typeof value === "number" || typeof value === "string")) as Record<string, string | number>;
}

/**
 * The message `key` with `values`, or null when it cannot be said: next-intl answers a message whose
 * ICU value is missing with its own key (after reporting it), some setups throw.
 */
function say(t: Translate, key: string, values: Record<string, string | number>): string | null {
  if (!t.has(key)) return null;
  try {
    const text = t(key, values);
    return text && text !== key && !text.endsWith(key) ? text : null;
  } catch {
    return null;
  }
}

/** `errors.generic` with the request id (the reference support asks for), or without one when none came. */
function generic(t: Translate, requestId?: string): string {
  return requestId ? t("errors.generic", { requestId }) : t("errors.genericNoReference");
}

/**
 * The sentence of an API refusal in the page's language (story 12-02, R1): `errors.<CODE>` with the
 * ICU values of `details` (`QUANTITY_UNAVAILABLE` → `{available}`). A 5xx, a code the catalogue does
 * not know, or a sentence whose values did not come gives `errors.generic` with the request id: the
 * API's French `message` is never shown.
 */
export function errorText(t: Translate, failure: ApiFailure): string {
  const { code, details, requestId, status } = failure;
  if ((status !== undefined && status >= 500) || !code || !KNOWN.has(code)) return generic(t, requestId);
  return say(t, `errors.${code}`, valuesOf(details)) ?? generic(t, requestId);
}

/** One refused field of `VALIDATION_FAILED`: its rules and the bounds they checked (`{ max: 500 }`). */
export type FieldRefusal = { field: string; rules: string[]; limits?: { min?: number; max?: number } };

/** The refused fields of a `VALIDATION_FAILED`, as the API lists them in `details`. */
export function refusedFields(failure: ApiFailure): FieldRefusal[] {
  if (failure.code !== "VALIDATION_FAILED" || !Array.isArray(failure.details)) return [];
  return failure.details.filter(
    (detail): detail is FieldRefusal => typeof (detail as FieldRefusal)?.field === "string" && Array.isArray((detail as FieldRefusal).rules),
  );
}

/**
 * A length rule that came with only one of its bounds (`@Length(8)` checks a minimum alone) says
 * that bound's own sentence: « between {min} and {max} » would lack a value (review 12-02 round 2).
 */
function oneSided(rule: string, values: Record<string, number>): string {
  if (rule !== "length" && rule !== "charLength") return rule;
  if (values.max === undefined && values.min !== undefined) return "minLength";
  if (values.min === undefined && values.max !== undefined) return "maxLength";
  return rule;
}

/**
 * What a refused field says in the page's language (story 12-02, R2): the first of its rules the
 * `validation` catalogue knows, with its `limits` (« At most 500 characters »); `validation.invalid`
 * otherwise. The field's own label stays the form's.
 */
export function validationText(t: Translate, refusal: FieldRefusal): string {
  const values = Object.fromEntries(Object.entries(refusal.limits ?? {}).filter(([, value]) => typeof value === "number")) as Record<string, number>;
  // A rule whose bound did not come says nothing: the next one does, or the plain sentence.
  for (const rule of refusal.rules) {
    const text = say(t, `validation.${oneSided(rule, values)}`, values);
    if (text) return text;
  }
  return t("validation.invalid");
}
