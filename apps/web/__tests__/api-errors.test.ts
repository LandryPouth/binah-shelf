import { API_ERROR_CODES } from "@binah/shared";
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import english from "../messages/en.json";
import french from "../messages/fr.json";
import { errorText, readApiFailure, refusedFields, type Translate, validationText } from "@/lib/api-errors";

const tr = (locale: "fr" | "en"): Translate =>
  createTranslator({ locale, messages: locale === "en" ? english : french, onError: () => {} }) as unknown as Translate;
const en = tr("en");
const fr = tr("fr");

describe("errorText (story 12-02, R1)", () => {
  it("INVALID_CREDENTIALS reads in English on /en and in French on /fr, never the API's message", () => {
    const failure = readApiFailure({ error: { code: "INVALID_CREDENTIALS", message: "Email ou mot de passe incorrect.", requestId: "req-1" } }, 401);
    expect(failure).not.toHaveProperty("message");
    expect(errorText(en, failure)).toBe(english.errors.INVALID_CREDENTIALS);
    expect(errorText(fr, failure)).toBe(french.errors.INVALID_CREDENTIALS);
    expect(errorText(en, failure)).not.toMatch(/incorrect/);
  });

  it("an unknown code says the generic sentence with the request id", () => {
    const text = errorText(en, readApiFailure({ error: { code: "SOMETHING_NEW", message: "Nouveau.", requestId: "req-42" } }, 409));
    expect(text).toContain("req-42");
    expect(text).toBe(createTranslator({ locale: "en", messages: english })("errors.generic", { requestId: "req-42" }));
  });

  it("a 5xx is always generic, even with a known code; no request id gives the sentence without reference", () => {
    expect(errorText(fr, { code: "INVALID_CREDENTIALS", requestId: "req-9", status: 503 })).toContain("req-9");
    expect(errorText(fr, { code: "INVALID_CREDENTIALS", status: 500 })).toBe(french.errors.genericNoReference);
    expect(errorText(en, readApiFailure("not json", 502))).toBe(english.errors.genericNoReference);
  });

  it("fills a code's ICU values from details; missing values fall back to the generic sentence", () => {
    expect(errorText(en, { code: "QUANTITY_UNAVAILABLE", details: { available: 2 } })).toContain("2");
    expect(errorText(fr, { code: "QUANTITY_UNAVAILABLE", details: { available: 2 } })).toContain("2");
    expect(errorText(en, { code: "QUANTITY_UNAVAILABLE", requestId: "req-3" })).toContain("req-3");
  });

  it("every code the API can send has its sentence in French and in English", () => {
    for (const code of API_ERROR_CODES) {
      expect(french.errors, code).toHaveProperty(code);
      expect(english.errors, code).toHaveProperty(code);
    }
  });
});

describe("validationText (story 12-02, R2)", () => {
  it("says a field's rule with its limit, in the page's language", () => {
    const [description] = refusedFields({ code: "VALIDATION_FAILED", details: [{ field: "description", rules: ["charLength"], limits: { min: 0, max: 500 } }] });
    expect(validationText(en, description!)).toContain("500");
    expect(validationText(en, description!)).toBe(createTranslator({ locale: "en", messages: english })("validation.charLength", { min: 0, max: 500 }));
    expect(validationText(fr, description!)).toBe(createTranslator({ locale: "fr", messages: french })("validation.charLength", { min: 0, max: 500 }));
  });

  it("a copy's description or reference the API refuses (`listingText`, its bounds from the real DTO) says its bound, not « Invalid value » (review 12-02 round 1, P1-2)", () => {
    // What `invalidFields` returns for ListingCopyDto (apps/api src/listings/listing-copy-refusal.spec.ts, « on a real DTO »).
    const description = { field: "description", rules: ["listingText"], limits: { min: 1, max: 500 } };
    const sellerRef = { field: "sellerRef", rules: ["listingText"], limits: { min: 1, max: 40 } };
    for (const [t, catalogue] of [[en, english], [fr, french]] as const) {
      expect(validationText(t, description)).not.toBe(catalogue.validation.invalid);
      expect(validationText(t, description)).toContain("500");
      expect(validationText(t, sellerRef)).toContain("40");
    }
  });

  it("a length with a minimum says both bounds; without one, only the maximum (review 12-02 round 1, P2-2)", () => {
    expect(validationText(en, { field: "note", rules: ["charLength"], limits: { min: 1, max: 200 } })).toBe("Between 1 and 200 characters.");
    expect(validationText(fr, { field: "note", rules: ["charLength"], limits: { min: 1, max: 200 } })).toBe("Entre 1 et 200 caractères.");
    expect(validationText(en, { field: "password", rules: ["length"], limits: { min: 10, max: 128 } })).toBe("Between 10 and 128 characters.");
    expect(validationText(en, { field: "description", rules: ["charLength"], limits: { min: 0, max: 500 } })).toBe("At most 500 characters.");
    expect(validationText(fr, { field: "description", rules: ["charLength"], limits: { min: 0, max: 500 } })).toBe("500 caractères au plus.");
  });

  it("a length with only one bound says that bound, never « Invalid value » (review 12-02 round 2)", () => {
    expect(validationText(en, { field: "code", rules: ["length"], limits: { min: 8 } })).toBe("At least 8 characters.");
    expect(validationText(fr, { field: "code", rules: ["length"], limits: { min: 8 } })).toBe("8 caractères au moins.");
    expect(validationText(en, { field: "note", rules: ["charLength"], limits: { max: 200 } })).toBe("At most 200 characters.");
  });

  it("bounds read as numbers of the page's language (review 12-02 round 2)", () => {
    expect(validationText(en, { field: "feeXaf", rules: ["max"], limits: { max: 1000000 } })).toBe("At most 1,000,000.");
    expect(validationText(fr, { field: "feeXaf", rules: ["max"], limits: { max: 1000000 } })).toMatch(/^1\s000\s000 au plus\.$/u);
  });

  it("an unknown rule, or a bound that did not come, gives the next rule or the plain sentence", () => {
    expect(validationText(en, { field: "x", rules: ["somethingNew"] })).toBe(english.validation.invalid);
    expect(validationText(en, { field: "x", rules: ["maxLength", "isString"] })).toBe(english.validation.isString);
    expect(validationText(fr, { field: "zones.0.districts", rules: ["districtsMissing", "deliveryRule"] })).toBe(french.validation.districtsMissing);
  });

  it("only a VALIDATION_FAILED lists refused fields", () => {
    expect(refusedFields({ code: "CART_EMPTY", details: [{ field: "a", rules: [] }] })).toEqual([]);
    expect(refusedFields({ code: "VALIDATION_FAILED", details: [{ field: "a", rules: ["isInt"] }, { nope: true }] })).toEqual([{ field: "a", rules: ["isInt"] }]);
  });
});
